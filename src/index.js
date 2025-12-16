/**
 * Invoice Parser Cloudflare Worker
 * Uses OpenRouter API with Google Gemini for AI-powered invoice data extraction
 * 
 * Endpoints:
 *   POST /parse - Parse invoice image
 *   POST /parse-url - Parse invoice from URL
 *   GET /health - Health check
 */

// CORS headers for cross-origin requests (n8n, etc.)
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Request-ID',
};

// Invoice extraction prompt optimized for Portuguese invoices
const EXTRACTION_PROMPT = `You are an expert invoice parser. Analyze this invoice image and extract ALL information into the JSON structure below.

IMPORTANT RULES:
1. Extract ALL text exactly as shown (preserve accents: ã, ç, é, etc.)
2. For Portuguese NIF/NIPC, format as 9 digits without spaces
3. Dates should be in ISO format (YYYY-MM-DD)
4. All monetary values as numbers (not strings), use dot as decimal separator
5. If a field is not found, use null (not empty string)
6. IBAN should include country code (PT50...)
7. VAT rates in Portugal are typically 6%, 13%, or 23%

Return this exact JSON structure:

{
  "vendor": {
    "name": "string",
    "vat_number": "string (NIF/NIPC)",
    "address": "string",
    "postal_code": "string",
    "city": "string",
    "country": "string",
    "phone": "string or null",
    "email": "string or null",
    "website": "string or null"
  },
  "customer": {
    "name": "string",
    "vat_number": "string (NIF/NIPC) or null",
    "address": "string or null",
    "postal_code": "string or null",
    "city": "string or null",
    "country": "string or null"
  },
  "invoice": {
    "type": "invoice|receipt|credit_note|debit_note",
    "number": "string",
    "series": "string or null",
    "date": "YYYY-MM-DD",
    "due_date": "YYYY-MM-DD or null",
    "currency": "EUR",
    "atcud": "string or null (Portuguese ATCUD code)",
    "qr_code_data": "string or null"
  },
  "line_items": [
    {
      "description": "string",
      "quantity": "number",
      "unit": "string or null",
      "unit_price": "number",
      "discount_percent": "number or null",
      "vat_rate": "number (percentage)",
      "vat_amount": "number",
      "total_without_vat": "number",
      "total_with_vat": "number"
    }
  ],
  "totals": {
    "subtotal": "number (before VAT)",
    "discount_total": "number or null",
    "vat_breakdown": [
      {
        "rate": "number",
        "base": "number",
        "amount": "number"
      }
    ],
    "vat_total": "number",
    "total": "number (final amount)"
  },
  "payment": {
    "method": "string or null (transferência, multibanco, etc.)",
    "iban": "string or null",
    "swift_bic": "string or null",
    "multibanco_entity": "string or null",
    "multibanco_reference": "string or null",
    "payment_reference": "string or null",
    "paid": "boolean or null",
    "paid_date": "YYYY-MM-DD or null",
    "paid_amount": "number or null"
  },
  "notes": "string or null (observations, terms, etc.)",
  "confidence_score": "number 0-100 (your confidence in extraction accuracy)"
}

Return ONLY the JSON object. No markdown formatting, no explanation, no code blocks.`;

/**
 * Validate API key from Authorization header
 */
function validateAuth(request, env) {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader) {
    return { valid: false, error: 'Missing Authorization header' };
  }
  
  const [scheme, token] = authHeader.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return { valid: false, error: 'Invalid Authorization format. Use: Bearer <token>' };
  }
  
  if (token !== env.API_KEY) {
    return { valid: false, error: 'Invalid API key' };
  }
  
  return { valid: true };
}

/**
 * Convert ArrayBuffer to base64 string efficiently (avoids stack overflow)
 */
function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 8192; // Process in 8KB chunks
  let binary = '';
  
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    // Build string incrementally to avoid stack overflow
    let chunkStr = '';
    for (let j = 0; j < chunk.length; j++) {
      chunkStr += String.fromCharCode(chunk[j]);
    }
    binary += chunkStr;
  }
  
  return btoa(binary);
}

/**
 * Fetch image from URL and convert to base64
 */
async function fetchImageAsBase64(url) {
  const response = await fetch(url, {
    headers: {
      'User-Agent': 'InvoiceParser/1.0'
    }
  });
  
  if (!response.ok) {
    throw new Error(`Failed to fetch image: ${response.status} ${response.statusText}`);
  }
  
  const contentType = response.headers.get('Content-Type') || 'image/jpeg';
  const buffer = await response.arrayBuffer();
  const base64 = arrayBufferToBase64(buffer);
  
  return { base64, contentType };
}

/**
 * Parse invoice using OpenRouter API with vision model
 */
async function parseInvoice(env, imageBase64, mimeType = 'image/jpeg') {
  const startTime = Date.now();
  
  // Call OpenRouter API with vision-capable model
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${env.OPENROUTER_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'google/gemini-2.5-flash-lite',
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: EXTRACTION_PROMPT },
            { type: 'image_url', image_url: { url: `data:${mimeType};base64,${imageBase64}` } }
          ]
        }
      ],
      max_tokens: 4096
    })
  });
  
  const processingTime = Date.now() - startTime;
  
  // Check for API errors
  if (!response.ok) {
    const errorText = await response.text();
    return {
      success: false,
      data: null,
      raw_response: errorText,
      parse_error: `OpenRouter API error: ${response.status} ${response.statusText}`,
      processing_time_ms: processingTime,
      model: 'google/gemini-2.0-flash-exp:free'
    };
  }
  
  const result = await response.json();
  
  // Try to parse the JSON response
  let parsedData;
  let parseError = null;
  
  // OpenRouter uses OpenAI-compatible format: choices[0].message.content
  const rawResponse = result.choices?.[0]?.message?.content || (typeof result === 'string' ? result : JSON.stringify(result));
  
  try {
    // Clean up common issues in AI responses
    let jsonStr = rawResponse;
    
    // Remove markdown code blocks if present
    jsonStr = jsonStr.replace(/```json\s*/gi, '').replace(/```\s*/g, '');
    
    // Fix escaped underscores (\_) which break JSON parsing
    jsonStr = jsonStr.replace(/\\_/g, '_');
    
    // Fix markdown links in strings like [text](url) -> just the url
    jsonStr = jsonStr.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$2');
    
    // Find JSON object
    let jsonMatch = jsonStr.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      let jsonContent = jsonMatch[0];
      
      // Try to parse, if it fails try to fix truncated JSON
      try {
        parsedData = JSON.parse(jsonContent);
      } catch {
        // Try to fix truncated JSON by closing open structures
        // Remove incomplete last property/value
        jsonContent = jsonContent.replace(/,\s*"[^"]*"?\s*:?\s*"?[^"]*$/, '');
        jsonContent = jsonContent.replace(/,\s*\{[^}]*$/, '');
        jsonContent = jsonContent.replace(/,\s*\[[^\]]*$/, '');
        
        // Count and close open brackets/braces
        const openBraces = (jsonContent.match(/\{/g) || []).length;
        const closeBraces = (jsonContent.match(/\}/g) || []).length;
        const openBrackets = (jsonContent.match(/\[/g) || []).length;
        const closeBrackets = (jsonContent.match(/\]/g) || []).length;
        
        // Close arrays first, then objects
        for (let i = 0; i < openBrackets - closeBrackets; i++) {
          jsonContent += ']';
        }
        for (let i = 0; i < openBraces - closeBraces; i++) {
          jsonContent += '}';
        }
        
        parsedData = JSON.parse(jsonContent);
      }
    } else {
      throw new Error('No JSON object found in response');
    }
  } catch (e) {
    parseError = e.message;
    parsedData = null;
  }
  
  return {
    success: parsedData !== null,
    data: parsedData,
    raw_response: parseError ? rawResponse : undefined,
    parse_error: parseError,
    processing_time_ms: processingTime,
    model: 'google/gemini-2.0-flash-exp:free'
  };
}

/**
 *  Save parsed invoice data to D1 database
 */
async function saveInvoiceToDatabase(env, data, metadata) {
  const id = crypto.randomUUID();
  const now = Date.now();
  
  const invoice = data;
  
  await env.DB.prepare(`
    INSERT INTO parsed_invoices (
      id, organization_id, invoice_number, invoice_series, invoice_type,
      invoice_date, due_date,
      vendor_name, vendor_vat, vendor_address, vendor_email, vendor_phone,
      customer_name, customer_vat, customer_address,
      currency, subtotal, vat_amount, total_amount, discount_amount,
      payment_method, payment_iban, payment_swift, payment_reference,
      multibanco_entity, multibanco_reference,
      atcud, line_items, vat_breakdown, raw_json,
      completeness_score, ai_confidence, needs_review,
      source_type, source_filename,
      model_used, processing_time_ms,
      processed_at, created_at, updated_at
    ) VALUES (
      ?, ?, ?, ?, ?,
      ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?,
      ?, ?,
      ?, ?,
      ?, ?, ?
    )
  `).bind(
    id,
    metadata.organization_id,
    invoice.invoice?.number || null,
    invoice.invoice?.series || null,
    invoice.invoice?.type || 'invoice',
    invoice.invoice?.date || null,
    invoice.invoice?.due_date || null,
    invoice.vendor?.name || null,
    invoice.vendor?.vat_number || null,
    invoice.vendor?.address || null,
    invoice.vendor?.email || null,
    invoice.vendor?.phone || null,
    invoice.customer?.name || null,
    invoice.customer?.vat_number || null,
    invoice.customer?.address || null,
    invoice.invoice?.currency || 'EUR',
    invoice.totals?.subtotal || null,
    invoice.totals?.vat_total || null,
    invoice.totals?.total || null,
    invoice.totals?.discount_total || null,
    invoice.payment?.method || null,
    invoice.payment?.iban || null,
    invoice.payment?.swift_bic || null,
    invoice.payment?.payment_reference || null,
    invoice.payment?.multibanco_entity || null,
    invoice.payment?.multibanco_reference || null,
    invoice.invoice?.atcud || null,
    JSON.stringify(invoice.line_items || []),
    JSON.stringify(invoice.totals?.vat_breakdown || []),
    JSON.stringify(invoice),
    null, // completeness_score - could calculate this
    invoice.confidence_score || null,
    invoice.confidence_score < 80 ? 1 : 0, // needs_review if low confidence
    metadata.source_type || 'api',
    metadata.source_filename || null,
    metadata.model,
    metadata.processing_time_ms,
    now,
    now,
    now
  ).run();
  
  return id;
}

/**
 * Handle invoice parsing request
 */
async function handleParseRequest(request, env) {
  // Extract and validate organization_id from query parameters
  const url = new URL(request.url);
  const organizationId = url.searchParams.get('organization_id');
  
  if (!organizationId) {
    return Response.json({
      success: false,
      error: 'Missing required query parameter: organization_id'
    }, { status: 400, headers: corsHeaders });
  }
  
  const contentType = request.headers.get('Content-Type') || '';
  let imageBase64, mimeType, sourceFilename = null;
  
  if (contentType.includes('application/json')) {
    // JSON body with base64 image
    const body = await request.json();
    
    if (body.image_url) {
      // Fetch from URL
      const fetched = await fetchImageAsBase64(body.image_url);
      imageBase64 = fetched.base64;
      mimeType = fetched.contentType;
      sourceFilename = body.image_url;
    } else if (body.image_base64) {
      // Direct base64
      imageBase64 = body.image_base64;
      mimeType = body.mime_type || 'image/jpeg';
      sourceFilename = body.filename || null;
    } else {
      return Response.json({
        success: false,
        error: 'Request must include either image_base64 or image_url'
      }, { status: 400, headers: corsHeaders });
    }
  } else if (contentType.includes('multipart/form-data')) {
    // Form data with file upload
    const formData = await request.formData();
    const file = formData.get('file') || formData.get('image');
    
    if (!file) {
      return Response.json({
        success: false,
        error: 'No file found in form data. Use field name "file" or "image"'
      }, { status: 400, headers: corsHeaders });
    }
    
    const buffer = await file.arrayBuffer();
    imageBase64 = arrayBufferToBase64(buffer);
    mimeType = file.type || 'image/jpeg';
    sourceFilename = file.name || null;
  } else {
    return Response.json({
      success: false,
      error: 'Unsupported Content-Type. Use application/json or multipart/form-data'
    }, { status: 400, headers: corsHeaders });
  }
  
  // Parse the invoice
  const result = await parseInvoice(env, imageBase64, mimeType);
  const requestId = request.headers.get('X-Request-ID') || crypto.randomUUID();
  
  // Save to database if parsing was successful
  let invoiceId = null;
  if (result.success && result.data) {
    try {
      invoiceId = await saveInvoiceToDatabase(env, result.data, {
        organization_id: organizationId,
        model: result.model,
        processing_time_ms: result.processing_time_ms,
        source_type: 'api',
        source_filename: sourceFilename
      });
    } catch (dbError) {
      console.error('Database save error:', dbError);
      // Don't fail the request, just note the error
      result.db_error = dbError.message;
    }
  }
  
  return Response.json({
    ...result,
    invoice_id: invoiceId,
    timestamp: new Date().toISOString(),
    request_id: requestId
  }, { 
    status: result.success ? 200 : 422,
    headers: corsHeaders 
  });
}

/**
 * Main request handler
 */
export default {
  async fetch(request, env, _ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    
    // Handle CORS preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }
    
    // Health check endpoint (no auth required)
    if (path === '/health' && request.method === 'GET') {
      return Response.json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        version: '1.0.0'
      }, { headers: corsHeaders });
    }
    
    // All other endpoints require authentication
    const auth = validateAuth(request, env);
    if (!auth.valid) {
      return Response.json({
        success: false,
        error: auth.error
      }, { status: 401, headers: corsHeaders });
    }
    
    try {
      // Parse invoice endpoint
      if ((path === '/parse' || path === '/') && request.method === 'POST') {
        return await handleParseRequest(request, env);
      }
      
      // Unknown endpoint
      return Response.json({
        success: false,
        error: `Unknown endpoint: ${request.method} ${path}`,
        available_endpoints: [
          'POST /parse - Parse invoice (JSON or multipart)',
          'GET /health - Health check'
        ]
      }, { status: 404, headers: corsHeaders });
      
    } catch (error) {
      console.error('Request error:', error);
      
      return Response.json({
        success: false,
        error: error.message,
        type: error.constructor.name
      }, { status: 500, headers: corsHeaders });
    }
  }
};
