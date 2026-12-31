/** RFC 8414 authorization server metadata for FlyPic's connected-app OAuth. */
import { NextResponse } from 'next/server';
import { issuerFrom } from '@/lib/oauth/store';
import { OAUTH_SCOPES } from '@/lib/oauth/scopes';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
    const issuer = issuerFrom(new URL(req.url).origin);
    return NextResponse.json(
        {
            issuer,
            authorization_endpoint: `${issuer}/oauth/authorize`,
            token_endpoint: `${issuer}/api/oauth/token`,
            registration_endpoint: `${issuer}/api/oauth/register`,
            revocation_endpoint: `${issuer}/api/oauth/revoke`,
            scopes_supported: OAUTH_SCOPES,
            response_types_supported: ['code'],
            grant_types_supported: ['authorization_code', 'refresh_token'],
            token_endpoint_auth_methods_supported: ['none'],
            revocation_endpoint_auth_methods_supported: ['none'],
            code_challenge_methods_supported: ['S256'],
            authorization_response_iss_parameter_supported: true,
            service_documentation: `${issuer}/mcp/docs`,
        },
        { headers: { 'Cache-Control': 'public, max-age=300', 'Access-Control-Allow-Origin': '*' } },
    );
}
