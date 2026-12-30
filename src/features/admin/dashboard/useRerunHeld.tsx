import { useState } from 'react';
import { useMutation } from '@apollo/client/react';
import { Sentences } from '@/features/Sentences';
import { useAction } from '@/shared/api';
import { useConfirm, useToast } from '@/shared/ui';
import { AdminDashboardRerunHeld, dashboardRefetch } from './api';
import { rerunToast, type RerunScope } from './model';

/**
 * 보류 재시도 (AD-01 ⑦ [재시도] · ⑨ [전체 재시도], E-35). 확정 건은 서버가 건너뛴다.
 * 행 재시도는 바로, 전체 재시도는 확인 다이얼로그를 거친다. 끝나면 목록 · 요약 · 메뉴 배지를 다시 부른다.
 */
export function useRerunHeld() {
  const [rerun] = useMutation(AdminDashboardRerunHeld);
  const confirm = useConfirm();
  const toast = useToast();
  /** 진행 중인 대상: 판정 id 또는 'all' */
  const [running, setRunning] = useState<string | null>(null);
  // 결과 토스트는 종류(success · info)가 결과에 따라 달라 useAction의 success(늘 success 토스트)를 쓰지 않는다.
  // 오류 토스트는 useAction이 그대로 맡는다 (시각규격 10-5 5항)
  const action = useAction((judgmentIds: string[] | null) =>
    rerun({ variables: { judgmentIds }, refetchQueries: dashboardRefetch(), awaitRefetchQueries: true }),
  );

  const runFor = async (key: string, ids: string[] | null, scope: RerunScope) => {
    setRunning(key);
    try {
      const r = await action.run(ids);
      const result = r?.data?.rerunHeldJudgments;
      if (result) {
        const t = rerunToast(result.processedCount, result.stillHeldCount, scope);
        toast[t.tone](t.message);
      }
    } finally {
      setRunning(null);
    }
  };

  return {
    running,
    retryOne: (judgmentId: string) => runFor(judgmentId, [judgmentId], 'one'),
    retryAll: async (heldCount: number) => {
      const ok = await confirm({
        title: `보류 ${heldCount}명을 다시 판정할까요?`,
        body: <Sentences items={['보류 건만 다시 판정해요.', '이미 확정된 판정은 바뀌지 않아요.']} />,
        confirmLabel: '전체 재시도',
      });
      if (ok) await runFor('all', null, 'all');
    },
  };
}
