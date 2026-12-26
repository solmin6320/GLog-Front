import { MembersTab } from '../members/MembersTab';

/** AD-01 회원 관리 (`/admin/members?status=&q=`). AdminLayout(폭 1120) 안에서 그려지므로 PageContainer를 두지 않는다. */
export default function AdminMembersPage() {
  return <MembersTab />;
}
