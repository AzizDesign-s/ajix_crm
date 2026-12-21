import { appearanceBootScript } from "@/lib/appearance-preferences";

export function GET() {
  return new Response(appearanceBootScript, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
