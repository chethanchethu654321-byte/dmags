import { NextResponse } from "next/server";

/**
 * Proxies workspace signup to the Express API so COMPANY_SIGNUP_SECRET can stay server-side.
 */
export async function POST(request) {
  const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Invalid JSON body" }, { status: 400 });
  }

  const headers = { "Content-Type": "application/json" };
  const secret = (process.env.COMPANY_SIGNUP_SECRET || "").trim();
  if (secret) {
    headers["x-company-signup-secret"] = secret;
  }

  const upstream = await fetch(`${apiBase}/auth/register-company-admin`, {
    method: "POST",
    headers,
    body: JSON.stringify(body)
  });

  const text = await upstream.text();
  const contentType = upstream.headers.get("content-type") || "application/json";
  return new NextResponse(text, {
    status: upstream.status,
    headers: { "Content-Type": contentType }
  });
}
