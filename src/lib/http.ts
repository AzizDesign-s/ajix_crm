import { NextResponse } from "next/server";

export type ApiError = { error: { code: string; message: string; requestId?: string } };

export function requestIdOf(request: Request) {
  return request.headers.get("x-request-id") ?? crypto.randomUUID();
}

export function jsonError(
  status: number,
  code: string,
  message: string,
  requestId?: string,
  extraHeaders?: HeadersInit,
) {
  return NextResponse.json<ApiError>(
    { error: { code, message, requestId } },
    { status, headers: { "x-request-id": requestId ?? "", ...extraHeaders } },
  );
}

export function jsonOk<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ data }, init);
}
