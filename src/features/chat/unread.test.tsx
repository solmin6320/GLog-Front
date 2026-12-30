import { screen } from '@testing-library/react';
import { backend, backendError } from '@/test/backend';
import { renderWithProviders } from '@/test/render';
import { useChatUnread } from './unread';

function Probe() {
  return <p>{JSON.stringify([...useChatUnread()])}</p>;
}
const team = (id: string, unreadChatCount: number | null) => ({ id, name: `팀${id}`, imageUrl: null, unreadChatCount });

describe('useChatUnread (49-4)', () => {
  it('팀마다 안 읽은 수. 0과 null은 없다', async () => {
    backend.on('myTeams', [team('1', 3), team('2', 0), team('3', null), team('4', 120)]);
    renderWithProviders(<Probe />);
    expect(await screen.findByText('[["1",3],["4",120]]')).toBeInTheDocument();
  });

  it('받지 못하면 아무 수도 없다', async () => {
    backend.on('myTeams', () => {
      throw backendError('INTERNAL_ERROR');
    });
    renderWithProviders(<Probe />);
    expect(await screen.findByText('[]')).toBeInTheDocument();
  });
});
