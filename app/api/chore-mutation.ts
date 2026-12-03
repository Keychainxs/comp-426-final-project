import { AccessError } from "@/server/db/household-permissions";
import { getSignedInUser } from "@/utils/supabase/auth";

const codes = {
  BAD_REQUEST: 400,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
};

export async function readChoreBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new AccessError("BAD_REQUEST", "Enter a valid JSON request body.");
  }
}

export async function choreMutation(
  rawId: string,
  successStatus: 200 | 201,
  mutate: (userId: string, id: number) => Promise<{ id: number }>,
) {
  try {
    const user = await getSignedInUser();
    if (!user)
      return Response.json(
        { error: "Sign in to manage chores." },
        { status: 401 },
      );
    const id = Number(rawId);
    if (!/^[1-9]\d*$/.test(rawId) || id > 2_147_483_647) {
      throw new AccessError("BAD_REQUEST", "Enter a valid resource ID.");
    }
    return Response.json(await mutate(user.id, id), { status: successStatus });
  } catch (error) {
    if (error instanceof AccessError) {
      return Response.json(
        { error: error.message },
        { status: codes[error.code] },
      );
    }
    console.error("Chore mutation failed", error);
    return Response.json(
      { error: "Couldn’t save the change. Please try again." },
      { status: 500 },
    );
  }
}
