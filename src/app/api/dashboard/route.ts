import { NextResponse } from "next/server";
import { getDashboard } from "@/lib/metrics";

export async function GET() {
  return NextResponse.json(await getDashboard());
}
