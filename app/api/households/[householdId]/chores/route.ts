import { choreMutation, readChoreBody } from "@/app/api/chore-mutation";
import { createChore } from "@/server/db/chores";

export async function POST(
  request: Request,
  { params }: RouteContext<"/api/households/[householdId]/chores">,
) {
  const { householdId } = await params;
  return choreMutation(householdId, 201, async (userId, id) =>
    createChore(userId, id, await readChoreBody(request)),
  );
}
