import { createHousehold, listHouseholds } from "@/server/db/households";
import { getSignedInUser } from "@/utils/supabase/auth";

export async function GET() {
  const user = await getSignedInUser();
  if (!user)
    return Response.json(
      { error: "Sign In to View Your Households." },
      { status: 401 },
    );

  return Response.json(
    { households: await listHouseholds(user.id) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const user = await getSignedInUser();
  if (!user)
    return Response.json(
      { error: "Sign In to Create a Household." },
      { status: 401 },
    );

  const body = await request.json().catch(() => null);
  const result = await createHousehold(user.id, body?.name);
  return Response.json(result, {
    status: "error" in result ? 400 : 201,
    headers: { "Cache-Control": "private, no-store" },
  });
}
