import { Textbooks } from "@/components/textbooks";
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Textbooks id={(await params).id} reader />;
}
