import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useMutation } from '@apollo/client/react';
import { MSG, teamImageLater, teamImageRetry, type TeamImageFailure } from '@/domain/messages';
import { Sentences } from '@/features/Sentences';
import { useTeamScope, type TeamScopeTeam } from '@/guards';
import { useWriteField } from '@/session';
import { useAction } from '@/shared/api';
import { LIMITS, trimBlank, validateTeamName, VALIDATION_MSG } from '@/shared/lib/validators';
import { Avatar, Button, Card, InfoBox, SectionHeader, TextArea, TextField, useToast } from '@/shared/ui';
import { TeamUpdateInfoMutation } from '../api';
import { KEEP_IMAGE, sentencesOf, TEAM_COPY, validateTeamDescription, type TeamImagePick } from '../lib';
import { useTeamImage } from '../useTeamImage';
import m from './Manage.module.css';
import { TeamImageField } from './TeamImageField';
import s from './TeamInfo.module.css';

const HEADING = '팀 이름 · 설명 · 이미지';

/**
 * 수정 중 — 칸 · 검사 · 문구는 팀 만들기(TM-02)와 같다.
 * [저장]은 바뀐 것만 보낸다: 이름 · 설명이 먼저, 이미지가 다음. 칸 오류로 거절될 수 있는 것이 이름 · 설명이라서다.
 * 이미지만 실패하면 칸을 연 채로 알리고, 다시 누르면 이미지만 보낸다.
 */
function InfoForm({ team, onClose }: { team: TeamScopeTeam; onClose: () => void }) {
  // 연 때의 값(저장되면 저장한 값). '바뀐 것이 있나'는 이것과 견준다 — 보는 사이 다른 곳에서 바뀐 값과 견주면 손대지 않은 값을 저장하게 된다
  const [initial, setInitial] = useState({ name: team.name, description: team.description ?? '' });
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [nameError, setNameError] = useState<string | null>(null);
  const [descriptionError, setDescriptionError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const changed = trimBlank(name) !== trimBlank(initial.name) || trimBlank(description) !== trimBlank(initial.description);

  const [image, setImage] = useState<TeamImagePick>(KEEP_IMAGE);
  const [opening, setOpening] = useState(false);
  /** 이미지 칸의 첫 글자. 이름 칸을 벗어날 때 바뀐다 — 치는 동안 바꾸면 바탕색이 계속 깜박인다 */
  const [shownName, setShownName] = useState(team.name);
  const [step, setStep] = useState<'info' | 'image' | null>(null);
  const saving = step !== null;
  /** 이미지를 저장하지 못한 까닭 — 버튼 줄 위 상자 */
  const [failure, setFailure] = useState<string[] | null>(null);
  const teamImage = useTeamImage();
  const toast = useToast();
  useWriteField('short', changed || image.kind !== 'keep');

  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    const el = nameRef.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);

  const [updateInfo] = useMutation(TeamUpdateInfoMutation);
  // 답의 id · name · description이 같은 Team 캐시 칸을 바꿔 제목 아래 · 경로 표시 · 탭 제목이 바로 새 이름이 된다
  const save = useAction((input: { name: string; description: string }) => updateInfo({ variables: { teamId: team.id, ...input } }), {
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

  const imageFailed = (f: TeamImageFailure, infoSaved: boolean) => {
    const prefix = infoSaved ? [TEAM_COPY.infoSaved] : [];
    if (mounted.current) {
      setFailure([...prefix, ...sentencesOf(teamImageRetry(f))]);
      return;
    }
    // 다른 화면으로 갔다 — [저장]을 다시 누를 수 없다
    const text = [...prefix, teamImageLater(f)].join(' ');
    if (f.code === 'RATE_LIMITED') toast.info(text);
    else toast.error(text);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || opening) return;
    const nErr = validateTeamName(name);
    const dErr = validateTeamDescription(description);
    setNameError(nErr);
    setDescriptionError(dErr);
    if (nErr || dErr) {
      (nErr ? nameRef : descriptionRef).current?.focus();
      return;
    }
    if (!changed && image.kind === 'keep') {
      onClose();
      return;
    }
    setFailure(null);
    try {
      if (changed) {
        setStep('info');
        // 설명을 지울 때는 null이 아니라 빈 글자다 — null이면 서버가 그대로 둔다 (흐름문구 44-7)
        const next = { name: trimBlank(name), description: trimBlank(description) };
        if ((await save.run(next)) === undefined) return;
        setInitial(next);
      }
      if (image.kind !== 'keep') {
        setStep('image');
        const { failure: failed, silent } = await (image.kind === 'set' ? teamImage.upload(team.id, image.blob) : teamImage.remove(team.id));
        if (silent) return;
        if (failed) {
          imageFailed(failed, changed);
          return;
        }
      }
      toast.success(MSG.saved);
      onClose();
    } finally {
      setStep(null);
    }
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
        readOnly={saving}
        error={nameError}
        onChange={(e) => {
          setName(e.target.value);
          if (nameError) setNameError(null);
        }}
        onBlur={() => setShownName(trimBlank(name) || team.name)}
      />
      <TextArea
        ref={descriptionRef}
        label="팀 설명"
        optionalLabel="(선택)"
        value={description}
        maxLength={LIMITS.teamDescription}
        counter
        rows={3}
        readOnly={saving}
        error={descriptionError}
        onChange={(e) => {
          setDescription(e.target.value);
          if (descriptionError) setDescriptionError(null);
        }}
      />
      <TeamImageField
        name={shownName}
        current={team.imageUrl}
        pick={image}
        onPick={(p) => {
          setImage(p);
          setFailure(null);
        }}
        opening={opening}
        onOpening={setOpening}
        locked={saving}
        uploading={step === 'image'}
      />
      {failure ? (
        <div className={s.failure}>
          <InfoBox tone="warn" icon="alert" role="status">
            <Sentences items={failure} />
          </InfoBox>
        </div>
      ) : null}
      <div className={s.actions}>
        <Button variant="outline" disabled={saving} onClick={onClose}>
          취소
        </Button>
        <Button type="submit" loading={saving || opening}>
          저장
        </Button>
      </div>
    </form>
  );
}

/**
 * TM-06 팀 이름 · 설명 · 이미지 (흐름문구 44절 · 47절, 시각규격 31절 1항). 평소에는 글자로 보이고 [수정]을 누르면 같은 카드가 입력칸이 된다.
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
      <SectionHeader id="manage-info-heading" title={HEADING} />
      <Card>
        {open ? (
          <InfoForm team={team} onClose={() => setOpen(false)} />
        ) : (
          <div className={s.view}>
            <Avatar name={team.name} imageUrl={team.imageUrl} size={72} shape="square" />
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
            <Button ref={editRef} variant="outline" size="sm" aria-label={`수정: ${HEADING}`} onClick={() => setOpen(true)}>
              수정
            </Button>
          </div>
        )}
      </Card>
    </section>
  );
}
