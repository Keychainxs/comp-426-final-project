import { choreMutation, readChoreBody } from "@/app/api/chore-mutation";
import { deleteChore, updateChore } from "@/server/db/chores";

type Context = RouteContext<"/api/chores/[choreId]">;

export async function PATCH(request: Request, { params }: Context) {
  const { choreId } = await params;
  return choreMutation(choreId, 200, async (userId, id) =>
    updateChore(userId, id, await readChoreBody(request)),
  );
}

export async function DELETE(_request: Request, { params }: Context) {
  const { choreId } = await params;
  return choreMutation(choreId, 200, deleteChore);
}
