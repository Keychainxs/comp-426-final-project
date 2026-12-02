export type AssignmentView = "overdue" | "upcoming" | "completed";

export function getAssignmentView(
  assignment: { completed: boolean; dueDate: string | null },
  today: string | null,
): AssignmentView {
  if (assignment.completed) return "completed";
  if (
    assignment.dueDate !== null &&
    today !== null &&
    assignment.dueDate < today
  ) {
    return "overdue";
  }
  return "upcoming";
}
