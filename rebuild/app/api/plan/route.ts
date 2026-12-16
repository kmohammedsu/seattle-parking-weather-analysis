import { plan } from "@/lib/planner";
import { ZodError } from "zod";
export async function POST(request: Request) {
  try {
    const text = await request.text();
    if (text.length > 2500)
      return Response.json(
        { error: "Trip request is too large." },
        { status: 413 },
      );
    return Response.json(await plan(JSON.parse(text)), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return Response.json(
      {
        error:
          e instanceof ZodError
            ? "Check the trip fields and try again."
            : e instanceof Error
              ? e.message
              : "Unable to plan this trip.",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
}
