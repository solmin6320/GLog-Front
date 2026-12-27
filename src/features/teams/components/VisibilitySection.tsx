import { useMutation } from '@apollo/client/react';
import { useTeamScope } from '@/guards';
import { Sentences } from '@/features/Sentences';
import { useAction } from '@/shared/api';
import { Card, SectionHeader, Switch } from '@/shared/ui';
import { TeamSetVisibilityMutation } from '../api';
import { TEAM_COPY } from '../lib';
import m from './Manage.module.css';

/** TM-06 ⑦ 공개 설정 — 확인 없이 즉시 반영(낙관적 응답, 설계서 3-6). 값은 TeamScope 팀(캐시)에서 읽는다 */
export function VisibilitySection() {
  const { team, refetch } = useTeamScope();
  const [setVisibility] = useMutation(TeamSetVisibilityMutation);
  const change = useAction(
    (isPublic: boolean) => {
      // 캐시가 Team:{id}를 찾도록 __typename을 함께 준다 (생성 타입에는 없어서 변수로 넘긴다)
      // 새 이미지 주소는 서버만 안다. 답이 올 때까지는 지금 주소다 (흐름문구 47-6)
      const optimistic = { __typename: 'Team' as const, id: team.id, isPublic, imageUrl: team.imageUrl };
      return setVisibility({
        variables: { teamId: team.id, isPublic },
        optimisticResponse: { setTeamVisibility: optimistic },
      });
    },
    { success: TEAM_COPY.visibilityChanged },
  );

  const onChange = async (next: boolean) => {
    const res = await change.run(next);
    if (res !== undefined) refetch();
  };

  return (
    <section className={m.section} aria-labelledby="manage-visibility-heading">
      <SectionHeader id="manage-visibility-heading" title="공개 설정" />
      <Card>
        <Switch
          checked={team.isPublic}
          disabled={change.pending}
          onChange={(v) => void onChange(v)}
          label="공개"
          description={<Sentences items={TEAM_COPY.visibilityHint} />}
        />
      </Card>
    </section>
  );
}
