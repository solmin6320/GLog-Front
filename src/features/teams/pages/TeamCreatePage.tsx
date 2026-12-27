import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useMutation } from '@apollo/client/react';
import { teamImageLater } from '@/domain/messages';
import type { CreateTeamInput, TeamCreateMutation as TeamCreated } from '@/gql/graphql';
import { useDocumentTitle } from '@/layouts/useDocumentTitle';
import { useWriteField } from '@/session';
import { Sentences } from '@/features/Sentences';
import { useAction } from '@/shared/api';
import { paths } from '@/shared/lib/paths';
import { isBlankText, LIMITS, trimBlank, validateTeamName } from '@/shared/lib/validators';
import { Avatar, Button, Card, InfoBox, LinkButton, PageContainer, PageTitle, RadioCard, SectionHeader, TextArea, TextField, useToast } from '@/shared/ui';
import { REFRESH_SESSION, TeamCreateMutation } from '../api';
import { forgetMyWeek } from '../hooks';
import { KEEP_IMAGE, sentencesOf, TEAM_COPY, validateTeamDescription, type TeamImagePick } from '../lib';
import { useTeamImage } from '../useTeamImage';
import { InviteCodeBox } from '../components/InviteCodeBox';
import { TeamImageField } from '../components/TeamImageField';
import s from './TeamPages.module.css';

type Created = { teamId: string; name: string; inviteCode: string };
type PickedImage = Extract<TeamImagePick, { kind: 'set' }>;
/** 팀을 만든 뒤의 이미지. failure는 실패했을 때의 문장들 */
type CreatedImage = { preview: string; state: 'uploading' | 'done' | 'failed'; failure: readonly string[] };

/** ①~④ 입력 */
function CreateForm({ onCreated }: { onCreated: (c: Created, image: PickedImage | null) => void }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [nameError, setNameError] = useState<string | null>(null);
  const [descriptionError, setDescriptionError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState<TeamImagePick>(KEEP_IMAGE);
  const [opening, setOpening] = useState(false);
  /** 이미지 칸의 첫 글자. 이름 칸을 벗어날 때 바뀐다 — 치는 동안 바꾸면 바탕색이 계속 깜박인다 */
  const [shownName, setShownName] = useState('');
  useWriteField('short', !isBlankText(name) || !isBlankText(description) || image.kind === 'set');

  const [createTeam] = useMutation(TeamCreateMutation);
  const create = useAction(
    async (input: CreateTeamInput) => {
      let made: TeamCreated['createTeam'] | null = null;
      try {
        await createTeam({
          variables: { input },
          // 팀이 생기면 세션의 hasTeam이 바뀐다 (CM-01 분기)
          refetchQueries: [REFRESH_SESSION],
          awaitRefetchQueries: true,
          update: (cache, { data }) => {
            made = data?.createTeam ?? null;
            forgetMyWeek(cache);
          },
        });
      } catch (err) {
        // 팀은 생겼고 뒤따르는 세션 조회만 실패했다 — 실패로 알리면 다시 눌러 팀이 둘이 된다
        if (!made) throw err;
      }
      return made as TeamCreated['createTeam'] | null;
    },
    {
      // 빈도 제한은 이름 칸이 아니라 안내 토스트(흐름문구 35-2)
      rateLimit: 'createTeam',
      onError: (e) => {
        if (e.code !== 'VALIDATION_FAILED') return false;
        if (e.field === 'description') setDescriptionError(validateTeamDescription(description) ?? '팀 설명을 다시 확인해 주세요.');
        else setNameError(validateTeamName(name) ?? '팀 이름을 다시 확인해 주세요.');
        return true;
      },
    },
  );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (create.pending || opening) return;
    const nErr = validateTeamName(name);
    const dErr = validateTeamDescription(description);
    setNameError(nErr);
    setDescriptionError(dErr);
    if (nErr) {
      nameRef.current?.focus();
      return;
    }
    if (dErr) return;
    const payload = await create.run({ name: trimBlank(name), description: trimBlank(description) || null, isPublic });
    if (payload) onCreated({ teamId: payload.team.id, name: payload.team.name, inviteCode: payload.inviteCode }, image.kind === 'set' ? image : null);
  };

  return (
    <>
      <PageTitle title="팀 만들기" />
      <Card>
        <form onSubmit={(e) => void submit(e)} noValidate>
          <TextField
            ref={nameRef}
            label="팀 이름"
            required
            value={name}
            maxLength={LIMITS.teamName}
            counter
            autoComplete="off"
            error={nameError}
            onChange={(e) => {
              setName(e.target.value);
              if (isBlankText(e.target.value)) setShownName('');
              if (nameError) setNameError(null);
            }}
            onBlur={() => setShownName(trimBlank(name))}
          />
          <TextArea
            label="팀 설명"
            optionalLabel="(선택)"
            value={description}
            maxLength={LIMITS.teamDescription}
            counter
            rows={3}
            error={descriptionError}
            onChange={(e) => {
              setDescription(e.target.value);
              if (descriptionError) setDescriptionError(null);
            }}
          />
          <TeamImageField
            creating
            name={shownName}
            current={null}
            pick={image}
            onPick={setImage}
            opening={opening}
            onOpening={setOpening}
            locked={create.pending}
          />
          {/* ③ 5-2-4 차이를 한 줄로 */}
          <fieldset className={s.fieldset}>
            <legend className={s.legend}>공개 설정</legend>
            <div className={s.radioGroup}>
              <RadioCard
                name="team-visibility"
                value="public"
                checked={isPublic}
                onChange={() => setIsPublic(true)}
                title="공개"
                description={<Sentences items={TEAM_COPY.publicChoice} />}
              />
              <RadioCard
                name="team-visibility"
                value="private"
                checked={!isPublic}
                onChange={() => setIsPublic(false)}
                title="비공개"
                description={<Sentences items={TEAM_COPY.privateChoice} />}
              />
            </div>
          </fieldset>
          <div className={s.formActions}>
            <LinkButton to={paths.teams()} variant="outline">
              취소
            </LinkButton>
            <Button type="submit" loading={create.pending || opening}>
              팀 만들기
            </Button>
          </div>
        </form>
      </Card>
    </>
  );
}

const IMAGE_BOX = {
  uploading: { tone: 'mute', icon: 'clock' },
  done: { tone: 'ok', icon: 'check' },
  failed: { tone: 'warn', icon: 'alert' },
} as const;

/** ⑤ 초대코드 안내 + ⑥ 팀으로 이동 (Q-01 기본값: 여기서 보여 주고, 팀장은 TM-06에서 다시 볼 수 있다) */
function CreatedView({ created, image }: { created: Created; image: CreatedImage | null }) {
  const headRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    headRef.current?.focus();
  }, []);
  return (
    <>
      <div ref={headRef} tabIndex={-1} className={s.focusTarget}>
        <PageTitle
          title="팀을 만들었어요."
          sub={created.name}
          mark={image ? <Avatar name={created.name} imageUrl={image.state === 'failed' ? null : image.preview} size={56} shape="square" /> : null}
        />
      </div>
      {image ? (
        <div className={s.block}>
          <InfoBox
            {...IMAGE_BOX[image.state]}
            role="status"
            action={
              image.state === 'failed' ? (
                <LinkButton to={paths.teamManage(created.teamId)} variant="outline" size="sm">
                  팀 관리로 가기
                </LinkButton>
              ) : null
            }
          >
            {image.state === 'failed' ? (
              <Sentences items={image.failure} />
            ) : image.state === 'done' ? (
              TEAM_COPY.createdImageUploaded
            ) : (
              TEAM_COPY.createdImageUploading
            )}
          </InfoBox>
        </div>
      ) : null}
      <Card>
        <SectionHeader title="초대코드" />
        <InviteCodeBox code={created.inviteCode} note="팀 관리 화면에서 언제든 다시 볼 수 있어요." />
        <div className={s.formActions}>
          <LinkButton to={paths.team(created.teamId)}>팀 보러 가기</LinkButton>
        </div>
      </Card>
    </>
  );
}

/**
 * TM-02 팀 생성 (화면설계서 5-1-13).
 * 팀이 생기면 바로 완료 화면으로 바꾸고 이미지는 거기서 올린다 — 만들기 칸이 사라져, 이미지가 실패해도 팀을 두 번 만들 길이 없다.
 */
export default function TeamCreatePage() {
  useDocumentTitle('팀 만들기');
  const [created, setCreated] = useState<Created | null>(null);
  const [image, setImage] = useState<CreatedImage | null>(null);
  const teamImage = useTeamImage();
  const toast = useToast();
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const onCreated = async (next: Created, picked: PickedImage | null) => {
    setCreated(next);
    if (!picked) return;
    const { preview } = picked;
    setImage({ preview, state: 'uploading', failure: [] });
    const { failure, silent } = await teamImage.upload(next.teamId, picked.blob);
    if (silent) return;
    const sentences = failure ? [TEAM_COPY.createdImageFailed, ...sentencesOf(teamImageLater(failure))] : [];
    if (mounted.current) setImage({ preview, state: failure ? 'failed' : 'done', failure: sentences });
    // 다른 화면으로 갔다 — 결과를 토스트로 알린다
    else if (!failure) toast.success(TEAM_COPY.createdImageUploaded);
    else if (failure.code === 'RATE_LIMITED') toast.info(sentences.join(' '));
    else toast.error(sentences.join(' '));
  };

  return (
    <PageContainer width="md">
      {created ? <CreatedView created={created} image={image} /> : <CreateForm onCreated={(c, picked) => void onCreated(c, picked)} />}
    </PageContainer>
  );
}
