import { DesignStudio } from "@/components/admin/design-studio";
import { PageHeader } from "@/components/ui/page-header";
import { requireSuperAdmin } from "@/modules/auth/auth.service";
import { getRaffleDetailForActor } from "@/modules/raffles/raffle.service";
import { listRaffleMediaAssets } from "@/modules/themes/storage-upload.service";
import { getRaffleThemeWorkspace } from "@/modules/themes/theme.service";

export const dynamic = "force-dynamic";

export default async function AdminRaffleDesignPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const actor = await requireSuperAdmin();
  const { id } = await params;

  const [detail, workspace, assets] = await Promise.all([
    getRaffleDetailForActor(actor, id),
    getRaffleThemeWorkspace(actor, id),
    listRaffleMediaAssets(actor, id),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Estudio de diseño"
        title={`Diseño: ${detail.raffle.title}`}
        description="Personaliza la página pública y la plantilla promocional sin editar código."
      />
      <DesignStudio
        raffle={{
          ...detail.raffle,
          drawAt: detail.raffle.drawAt.toISOString(),
        }}
        initialDraftConfig={workspace.draftConfig}
        initialPromoConfig={workspace.draftPromoConfig}
        initialAssets={assets.map((a) => ({
          id: a.id,
          objectPath: a.objectPath,
          assetKind: a.assetKind,
          mimeType: a.mimeType,
          signedUrl: a.signedUrl,
        }))}
        versions={workspace.versions.map((v) => ({
          id: v.id,
          version: v.version,
          status: v.status,
          templateKey: v.templateKey,
          publishedAt: v.publishedAt ? v.publishedAt.toISOString() : null,
        }))}
        draftVersion={workspace.draftVersion}
        publishedVersion={workspace.publishedVersion}
      />
    </div>
  );
}
