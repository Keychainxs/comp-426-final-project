import { joinHousehold } from "@/server/db/households";
import { getSignedInUser } from "@/utils/supabase/auth";

export async function POST(request: Request) {
  const user = await getSignedInUser();
  if (!user)
    return Response.json(
      { error: "Sign in to join a household." },
      { status: 401 },
    );

  const body = await request.json().catch(() => null);
  const result = await joinHousehold(user.id, body?.inviteCode);
  return Response.json(result, { status: "error" in result ? 400 : 200 });
}
