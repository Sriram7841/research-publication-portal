import { NextResponse } from "next/server";
import { withAdmin } from "@/lib/api";
import { dashboardStats } from "@/lib/publications";
export const GET = withAdmin(async () => NextResponse.json(await dashboardStats()));
