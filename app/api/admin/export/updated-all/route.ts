import { HttpError, fileResponse, withAdmin } from "@/lib/api";
import { exportAllUpdatedZip } from "@/lib/exports";
export const maxDuration = 300;
export const GET = withAdmin(async () => {
  try {
    const z = await exportAllUpdatedZip();
    return fileResponse(z.data, z.fileName, "application/zip");
  } catch (e: any) {
    throw new HttpError(400, e.message);
  }
});
