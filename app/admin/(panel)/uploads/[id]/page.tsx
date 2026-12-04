import { UploadDetail } from "@/components/admin/upload-detail";
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <UploadDetail id={(await params).id} />;
}
