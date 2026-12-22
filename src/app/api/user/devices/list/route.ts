import { NextRequest, NextResponse } from "next/server";
import { getAllUserDevicesWithDetails } from "@/dal/user/device/query";
import { verifyDeviceManageToken } from "@/lib/security/device-token";
import { getUserId } from "@/lib/db/user";
import { APP_CONFIG } from "@/utils/config";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const paramUserId = searchParams.get("userId");
    const token = searchParams.get("token");

    let targetUserId = await getUserId();

    if (!targetUserId) {
      if (!paramUserId || !token) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const verification = verifyDeviceManageToken(token);
      if (!verification.valid || verification.userId !== paramUserId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      targetUserId = paramUserId;
    }

    const devices = await getAllUserDevicesWithDetails(targetUserId, false);

    return NextResponse.json({
      devices,
      canRemove: true,
      timeUntilNext: null,
      maxDevices: APP_CONFIG.MAX_DEVICES_PER_USER,
    });
  } catch (error) {
    console.error("Error in device list API:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred" },
      { status: 500 },
    );
  }
}

export async function POST() {
  return NextResponse.json({ error: "Method not allowed" }, { status: 405 });
}
