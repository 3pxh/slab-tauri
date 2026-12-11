import { serve } from "https://deno.land/std@0.168.0/http/server.ts"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface VersionInfo {
  minimumVersion: string;
  iosUrl: string;
  androidUrl: string;
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // Return version information
    // This can be easily updated without redeploying the app.
    // Only Apple builds are forced to update: 2.1.0 (on-device puzzles) is live on the
    // App Store, but no matching Android release exists yet.
    // The old client picks iosUrl only for iPhone/iPad UAs; iPadOS webviews can report a
    // Macintosh UA, so non-Android requests get the App Store link for both URLs.
    const appStoreUrl = "https://apps.apple.com/us/app/slab-17/id6753980449"
    const isAndroid = /Android/i.test(req.headers.get('user-agent') ?? '')
    const versionInfo: VersionInfo = isAndroid
      ? {
          minimumVersion: "1.0.0",
          iosUrl: appStoreUrl,
          androidUrl: "https://play.google.com/store/apps/details?id=com.hoqqanen.slab",
        }
      : {
          minimumVersion: "2.1.0",
          iosUrl: appStoreUrl,
          androidUrl: appStoreUrl,
        }

    return new Response(
      JSON.stringify(versionInfo),
      { 
        status: 200, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )

  } catch (error) {
    console.error('Function error:', error)
    return new Response(
      JSON.stringify({ 
        error: 'Internal server error',
        details: error.message 
      }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )
  }
})

