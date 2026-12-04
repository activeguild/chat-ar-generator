import { ChatScreen } from '../../../components/ChatScreen/ChatScreen';

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ChatScreen projectId={id} />;
}
