import { useApolloClient } from '@apollo/client/react';
import { exemptionsRefetch } from './model';

/** 처리 중 사라진 기간 · 요청이면 목록을 다시 받고 창을 닫는다 */
export function useGoneHandler(onClose: () => void) {
  const client = useApolloClient();
  return () => {
    client.refetchQueries({ include: exemptionsRefetch() }).catch(() => undefined);
    onClose();
  };
}
