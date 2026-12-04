import { Workspace } from '../../../_components/workspace';
export default async function PlanPage({ params }: { params: Promise<{ projectId: string }> }) {
  return <Workspace view="plan" projectId={(await params).projectId} />;
}
