import { describe, expect, it, vi } from 'vitest';
import { ChatScreen } from '../../../components/ChatScreen/ChatScreen';
import ProjectPage from './page';

vi.mock('../../../components/ChatScreen/ChatScreen', () => ({ ChatScreen: () => null }));

describe('プロジェクトのページ', () => {
  it('URL の ID でチャット画面を出す', async () => {
    const element = await ProjectPage({ params: Promise.resolve({ id: 'p1' }) });
    expect(element.type).toBe(ChatScreen);
    expect(element.props).toEqual({ projectId: 'p1' });
  });
});
