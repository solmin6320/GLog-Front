import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useMutation } from '@apollo/client/react';
import { MSG } from '@/domain/messages';
import { useTeamScope, type TeamScopeTeam } from '@/guards';
import { useWriteField } from '@/session';
import { useAction } from '@/shared/api';
import { LIMITS, trimBlank, validateTeamName, VALIDATION_MSG } from '@/shared/lib/validators';
import { Button, Card, SectionHeader, TextArea, TextField } from '@/shared/ui';
import { TeamUpdateInfoMutation } from '../api';
import { validateTeamDescription } from '../lib';
import m from './Manage.module.css';
import s from './TeamInfo.module.css';

/** 수정 중 — 칸 · 검사 · 문구는 팀 만들기(TM-02)와 같다 */
function InfoForm({ team, onClose }: { team: TeamScopeTeam; onClose: () => void }) {
  // 연 때의 값. '바뀐 것이 있나'는 이것과 견준다 — 보는 사이 다른 곳에서 바뀐 값과 견주면 손대지 않은 값을 저장하게 된다
  const [initial] = useState({ name: team.name, description: team.description ?? '' });
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [nameError, setNameError] = useState<string | null>(null);
  const [descriptionError, setDescriptionError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const changed = trimBlank(name) !== trimBlank(initial.name) || trimBlank(description) !== trimBlank(initial.description);
  useWriteField('short', changed);

  useEffect(() => {
    const el = nameRef.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);

  const [updateInfo] = useMutation(TeamUpdateInfoMutation);
  // 답의 id · name · description이 같은 Team 캐시 칸을 바꿔 제목 아래 · 경로 표시 · 탭 제목이 바로 새 이름이 된다
  const save = useAction((input: { name: string; description: string }) => updateInfo({ variables: { teamId: team.id, ...input } }), {
    success: MSG.saved,
    onError: (e) => {
      if (e.code !== 'VALIDATION_FAILED') return false;
      // 서버는 이름이 빈 것만 칸을 알려 준다. 모르면 이름 칸 (흐름문구 44-4)
      if (e.field === 'description') {
        setDescriptionError('팀 설명을 다시 확인해 주세요.');
        descriptionRef.current?.focus();
      } else {
        setNameError(e.field === 'name' ? VALIDATION_MSG.required('팀 이름') : '팀 이름을 다시 확인해 주세요.');
        nameRef.current?.focus();
      }
      return true;
    },
  });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (save.pending) return;
    const nErr = validateTeamName(name);
    const dErr = validateTeamDescription(description);
    setNameError(nErr);
    setDescriptionError(dErr);
    if (nErr || dErr) {
      (nErr ? nameRef : descriptionRef).current?.focus();
      return;
    }
    if (!changed) {
      onClose();
      return;
    }
    // 설명을 지울 때는 null이 아니라 빈 글자다 — null이면 서버가 그대로 둔다 (흐름문구 44-7)
    const res = await save.run({ name: trimBlank(name), description: trimBlank(description) });
    if (res !== undefined) onClose();
  };

  return (
    <form onSubmit={(e) => void submit(e)} noValidate>
      <TextField
        ref={nameRef}
        label="팀 이름"
        required
        value={name}
        maxLength={LIMITS.teamName}
        counter
        autoComplete="off"
        readOnly={save.pending}
        error={nameError}
        onChange={(e) => {
          setName(e.target.value);
          if (nameError) setNameError(null);
        }}
      />
      <TextArea
        ref={descriptionRef}
        label="팀 설명"
        optionalLabel="(선택)"
        value={description}
        maxLength={LIMITS.teamDescription}
        counter
        rows={3}
        readOnly={save.pending}
        error={descriptionError}
        onChange={(e) => {
          setDescription(e.target.value);
          if (descriptionError) setDescriptionError(null);
        }}
      />
      <div className={s.actions}>
        <Button variant="outline" disabled={save.pending} onClick={onClose}>
          취소
        </Button>
        <Button type="submit" loading={save.pending}>
          저장
        </Button>
      </div>
    </form>
  );
}

/**
 * TM-06 팀 이름 · 설명 (흐름문구 44절, 시각규격 31절 1항). 평소에는 글자로 보이고 [수정]을 누르면 같은 카드가 입력칸이 된다.
 * 팀장 · 관리자가 같다. 값은 TeamScope 팀(캐시)에서 읽는다.
 */
export function TeamInfoSection() {
  const { team } = useTeamScope();
  const [open, setOpen] = useState(false);
  const editRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  // 닫으면 커서는 [수정]
  useEffect(() => {
    if (wasOpen.current && !open) editRef.current?.focus();
    wasOpen.current = open;
  }, [open]);
  const description = trimBlank(team.description);

  return (
    <section className={m.section} aria-labelledby="manage-info-heading">
      <SectionHeader id="manage-info-heading" title="팀 이름 · 설명" />
      <Card>
        {open ? (
          <InfoForm team={team} onClose={() => setOpen(false)} />
        ) : (
          <div className={s.view}>
            <dl className={s.values}>
              <div>
                <dt>팀 이름</dt>
                <dd className={s.name}>{team.name}</dd>
              </div>
              <div>
                <dt>팀 설명</dt>
                <dd className={description ? undefined : s.none}>{description || '없음'}</dd>
              </div>
            </dl>
            <Button ref={editRef} variant="outline" size="sm" aria-label="수정: 팀 이름 · 설명" onClick={() => setOpen(true)}>
              수정
            </Button>
          </div>
        )}
      </Card>
    </section>
  );
}
