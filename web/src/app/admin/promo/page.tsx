import { getPromo } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { Editor } from "./Editor";

export default async function AdminPromoPage() {
  await requireAdmin("/admin/promo");
  return (
    <>
      <h1>Акция</h1>
      <Editor promo={await getPromo()} />
    </>
  );
}
