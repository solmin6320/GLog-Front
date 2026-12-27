import { useMutation, useApolloClient } from '@apollo/client/react';
import type { TeamImageFailure } from '@/domain/messages';
import { useWriterContext } from '@/features/writing';
import { appError, normalizeError } from '@/shared/api';
import { putTeamImage } from '@/shared/api/teamImageStorage';
import { REFRESH_SESSION, TeamCreateImageUploadMutation, TeamRemoveImageMutation, TeamSetImageMutation } from './api';

/** 세션이 스스로 알리고 옮기는 실패 — 화면은 말하지 않는다 */
const SESSION_CODES = ['UNAUTHENTICATED', 'ACCOUNT_SUSPENDED'];

/** null = 됐다. silent = 로그인이 풀렸거나 회원이 바뀌었다. 이 결과를 말하지 않는다 */
export type TeamImageResult = { failure: TeamImageFailure | null; silent: boolean };

/**
 * 팀 이미지를 올리고 지운다 — 팀 만들기(TM-02) · 팀 관리(TM-06)가 함께 쓴다 (흐름문구 47-1 · 47-5).
 * 올리기는 주소 받기 → 저장소에 올리기 → 확정이다. 어느 걸음이 실패해도 스스로 다시 하지 않는다 —
 * 올린 파일 하나는 한 번만 확정되고, 주소 받기에는 횟수 제한이 있다.
 * 모두 부른 회원의 이름으로만 보낸다(writer). 그새 회원이 바뀌었으면 남은 걸음은 나가지 않는다. 화면을 떠나도 끝까지 간다.
 * 던지지 않는다.
 */
export function useTeamImage() {
  const client = useApolloClient();
  const context = useWriterContext();
  const [createUpload] = useMutation(TeamCreateImageUploadMutation);
  const [setImage] = useMutation(TeamSetImageMutation);
  const [removeImage] = useMutation(TeamRemoveImageMutation);

  const finish = (failure: TeamImageFailure | null): TeamImageResult => {
    // 로그아웃하거나 회원이 바뀌면 캐시를 비운다 — 앞 회원이 하던 일을 새 회원에게 말하지 않는다
    const isWriter = client.readQuery(REFRESH_SESSION)?.me?.id === context.writer;
    return { failure, silent: !isWriter || (failure !== null && SESSION_CODES.includes(failure.code)) };
  };

  return {
    async upload(teamId: string, image: Blob): Promise<TeamImageResult> {
      let confirming = false;
      try {
        const { data } = await createUpload({ variables: { teamId, contentType: image.type, size: image.size }, context });
        if (!data) throw appError('INTERNAL');
        const target = data.createTeamImageUpload;
        await putTeamImage(target, image);
        confirming = true;
        await setImage({ variables: { teamId, uploadId: target.uploadId }, context });
        return finish(null);
      } catch (err) {
        const { code, retryAfterSeconds } = normalizeError(err);
        // 확정은 됐는데 답만 못 받았을 수 있다
        const unconfirmed = confirming && (code === 'NETWORK' || code === 'INTERNAL');
        return finish({ action: 'set', code, retryAfterSeconds, unconfirmed });
      }
    },
    async remove(teamId: string): Promise<TeamImageResult> {
      try {
        await removeImage({ variables: { teamId }, context });
        return finish(null);
      } catch (err) {
        return finish({ action: 'remove', code: normalizeError(err).code, unconfirmed: false });
      }
    },
  };
}
