import { NextResponse } from "next/server";
import { requireUser } from "@/lib/supabase/require-user";

// Lets a client (or an admin) tag one of the client's leads with one of the
// client's standard tags, or clear it back to untagged. Clients can choose
// from the fixed tag set but can't create, rename or delete tags
// (lead_categories is read-only for them). Clients
// have no direct UPDATE grant on outreach.lead_statuses (see
// "Admins manage lead statuses" in its migration) -- the rest of that row
// (connection_request_date, connected_at, replied_at, ...) is
// admin-authoritative, sourced from the automation tool's own export, and shouldn't be
// touchable from here. Only category_id is ever written by this route.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;
  const { id: leadStatusId } = await params;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const { categoryId } = body as Record<string, unknown>;
  if (categoryId !== null && typeof categoryId !== "string") return NextResponse.json({ error: "Invalid category." }, { status: 400 });

  const { data: lead, error: leadError } = await auth.admin.schema("outreach").from("lead_statuses").select("id,client_id").eq("id", leadStatusId).single();
  if (leadError || !lead) return NextResponse.json({ error: "Prospect not found." }, { status: 404 });
  if (auth.role !== "admin" && lead.client_id !== auth.userId) return NextResponse.json({ error: "This prospect doesn't belong to you." }, { status: 403 });

  if (categoryId !== null) {
    const { data: category, error: categoryError } = await auth.admin.schema("outreach").from("lead_categories").select("id,client_id").eq("id", categoryId).single();
    if (categoryError || !category) return NextResponse.json({ error: "Category not found." }, { status: 404 });
    if (auth.role !== "admin" && category.client_id !== auth.userId) return NextResponse.json({ error: "This category doesn't belong to you." }, { status: 403 });
    if (auth.role === "admin" && category.client_id !== lead.client_id) return NextResponse.json({ error: "This category doesn't belong to this client." }, { status: 403 });
  }

  const { error: updateError } = await auth.admin.schema("outreach").from("lead_statuses").update({ category_id: categoryId }).eq("id", leadStatusId);
  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
