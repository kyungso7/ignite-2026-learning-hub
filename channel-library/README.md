# 코파일럿 클럽 Channel Library

Microsoft 365, Copilot, Power Platform 관련 유튜브 채널과 영상을 탐색하는 라이브러리입니다.

- 서비스: https://kyungso7.github.io/ignite-2026-learning-hub/channels/
- 배포 폴더: 저장소의 `channels/`
- 소스: 저장소의 `channel-library/`
- Supabase 프로젝트: `qghntdtpalrbcvdixcvk` (기존 Ignite 프로젝트)

## 제공 기능

채널과 영상 검색, 8개 제품 주제, 언어·공식/커뮤니티·채널별 필터, 추천·이름·인기·최신 영상 정렬, 페이지 구분, YouTube 원본 링크와 내장 재생, 개인 북마크·시청 완료·메모, 이메일 OTP 로그인과 계정별 기록 동기화를 제공합니다. 비로그인 기록은 현재 브라우저에 저장하며, 로그인 뒤 명시적으로 가져올 수 있습니다.

2026-12-12에 사용자의 Chrome 구독 화면에서 721개 채널을 추출하고 공개 소개를 기준으로 411개 관련 채널을 분류했습니다. 11,557개 영상은 각 채널의 공개 영상 탭에 표시된 최근 최대 30개 영상의 스냅샷입니다. 3개 채널은 영상 탭을 수집하지 못했으며 수집 보고서에 기록했습니다. 자동 분류 특성상 일부 채널·영상에는 관련 없는 콘텐츠가 포함됩니다. 언어 분류는 채널 소개와 영상 제목 기준입니다.

영상 날짜는 공개 화면의 상대 날짜에서 추정한 경우 `published_at_estimated: true`로 표시합니다. 정확한 업로드 시각은 공식 YouTube Data API로 갱신할 수 있습니다. 동영상 전체 이력 수집과 실시간 검색, 정기 자동 갱신은 현재 활성화하지 않았습니다.

전체 구독 원본과 브라우저 저장 MHTML은 로컬에만 보관합니다. 공개 저장소에는 선택한 채널의 공개 정보와 공개 영상 메타데이터만 게시합니다.

## 실행과 검증

Node.js 22 이상을 사용합니다.

```sh
cd channel-library
npm ci
# GitHub 체크아웃에서는 먼저 공개 스냅샷을 작업 데이터로 복원
node scripts/restore-snapshot.cjs
npm run build
npm run dev
```

로컬 URL은 `http://127.0.0.1:4173`입니다. 실행 중 서버는 Ctrl+C로 종료합니다.

```sh
npm test
npm run test:browser
```

단위 테스트는 데이터 관계, 복합 검색과 PostgreSQL RLS의 다른 계정 조회·변조 차단을 확인합니다. Chrome 테스트는 빌드 파일을 요청 라우팅으로 직접 제공해 검색, 필터, 저장 지속, 상세 화면, 메모, 완료, 재생기 정리, 모바일 가로 넘침을 검증합니다. `TEST_URL`을 설정하면 배포된 사이트에 동일한 검증을 실행할 수 있습니다. Chrome이 설치되어 있어야 합니다.

## 저장 구조

`ms_library_channels`와 `ms_library_videos`에 카탈로그를 저장합니다. 브라우저는 `ms_library_catalog_page` API로 현재 공개된 채널·영상을 조회합니다. 삭제된 채널과 숨긴 영상은 RLS에서 제외하며, 연결 실패 시 과거 스냅샷으로 돌아가지 않습니다. GitHub Pages의 정적 스냅샷은 원본 복원·수집용으로 보관합니다. 개인 기록은 `ms_library_state`의 `(user_id, item_key)`에 저장하며 RLS로 해당 계정만 조회·수정할 수 있습니다. 공개 API 키로 카탈로그를 수정할 수 없습니다.

`config.public.json`에는 프로젝트 URL과 publishable 키만 들어갑니다. 서비스 역할 키와 YouTube API 키는 환경 변수로만 제공합니다. 기존 Ignite 데이터는 별도 테이블에 있습니다. 이 앱은 자체 로그인 저장소를 사용합니다.

스키마는 `supabase/migrations/20261212_channel_library.sql`에 있습니다. 기존 프로젝트의 이메일 OTP/SMTP 설정을 사용하므로 코드 메일 제목에는 기존 허브 이름이 표시될 수 있습니다. 새로 구성할 때 이메일 템플릿에는 `{{ .Token }}`을 넣습니다.

## 관리자 화면

관리자 주소: https://kyungso7.github.io/ignite-2026-learning-hub/channels/#admin

`kyoungsoo@futureworkers.club`을 인증한 기본 관리자로 지정했습니다. 해당 이메일로 로그인하면 상단 **관리자** 메뉴가 표시됩니다.

- **채널 관리:** 등록 채널 검색, 채널 추가, 표시·숨김, 삭제 및 삭제된 채널 복구. 표시 중인 채널에는 **숨김**, 숨긴 채널에는 **표시** 버튼이 삭제 버튼 옆에 나타납니다. 상태 필터에서 표시 중·숨김·삭제된 채널을 구분할 수 있습니다. 채널을 숨기면 해당 채널과 영상이 일반 목록에서 제외되며, 다시 표시할 때 개별 영상의 기존 공개 설정을 유지합니다. 숨긴 채널을 삭제한 뒤 복구해도 숨김 상태를 유지합니다. 추가 시 `@핸들` 또는 해당 YouTube 주소와 채널명·주제를 입력합니다. 새 채널은 즉시 채널 파인더에 표시되며 영상은 다음 수집부터 등록됩니다.
- **영상 관리:** 전체 영상 검색, 공개·숨김 상태별 목록, 개별 영상 보이기·숨기기. 채널 삭제 시 그 채널의 영상도 공개 목록에서 제외됩니다. 복구 시 기존 개별 공개 설정이 유지됩니다.
- **회원·관리자:** 동일 Supabase 프로젝트의 가입 이메일 목록에서 이메일 인증을 마친 회원을 관리자로 지정·해제합니다. 기본 관리자는 해제할 수 없습니다.

권한 데이터와 변경 기록은 비공개 스키마 `ms_library_private`에 저장합니다. 사용자 본인이 수정 가능한 메타데이터는 권한 판정에 사용하지 않습니다. 모든 관리자 API는 호출 시점마다 확인된 이메일과 현재 권한을 검사하므로 권한을 해제하면 기존 로그인 세션에서도 관리자 작업이 차단됩니다. 공개 API는 invoker 권한을 유지하며, 승격이 필요한 내부 함수는 비공개 스키마에 두고 관리자 검사를 거칩니다. 관리자 화면의 변경은 GitHub 재배포 없이 Supabase에 적용됩니다.

관리자 기능 스키마는 `supabase/migrations/20261212052522_channel_library_admin.sql`입니다. 운영 검증은 `node scripts/check-admin-live.mjs`, 관리자 화면 검증은 `npm run test:admin`으로 실행합니다. 브라우저 테스트는 별도의 로컬 PostgreSQL 테스트 데이터와 테스트 로그인 상태를 사용하며 실제 이메일을 발송하거나 운영 계정 권한을 바꾸지 않습니다.

채널 표시·숨김 추가 스키마는 `supabase/migrations/20261212055100_channel_visibility.sql`입니다. 채널 공개 상태는 `ms_library_channels.is_visible`에 저장하며 관리자 전용 API에서만 바꿀 수 있습니다. 공개 카탈로그와 직접 테이블 조회 모두 RLS로 숨긴 채널과 해당 영상을 제외합니다.

## 쇼츠 라이브러리와 채널 신청

쇼츠 메뉴는 `#shorts`, 신청 페이지는 `#requests`, 관리자 신청 검토는 `#admin?tab=requests`입니다. 쇼츠는 YouTube 채널의 **Shorts 탭**에서 확인된 영상으로 분류하며 길이나 제목만으로 추정하지 않습니다. 최초 수집은 411개 등록 채널을 확인해 311개 채널의 최근 쇼츠 6,379개를 확보했습니다(채널별 최대 30개). 쇼츠가 없는 채널은 제외됩니다. 관리자 **쇼츠 관리**에서 검색 및 개별 보이기·숨기기를 처리합니다. 부모 채널의 숨김·삭제 정책과 개별 영상 설정 보존은 롱폼과 동일합니다.

```sh
node scripts/collect-public-shorts.mjs
npm run build
npm run test:requests
```

수집기는 실패한 채널의 기존 데이터를 보존하고 채널 ID 주소로 재시도합니다. `data/shorts-collection-report.json`에서 수집 결과를 확인합니다. 수집은 위 명령으로 실행하는 스냅샷 방식이며 자동 주기 수집은 설정하지 않았습니다. 빌드한 `channels/data/shorts-*.json`과 `channels/catalog.json`을 GitHub에 보관하며, 로컬 데이터는 `node scripts/restore-snapshot.cjs`로 복원합니다. 운영 Supabase 반영용 `node scripts/shorts-upload.cjs 0`은 500건씩 SQL을 출력하며 서비스 권한으로 실행해야 합니다. 공개·숨김 설정은 갱신하지 않습니다. 다음 배치는 500, 1000 순입니다.

신청자는 기존 이메일 OTP로 인증하고 로그인해야 합니다. 서버는 실제 `auth.users.email_confirmed_at`과 신청자 ID를 검사하고 이메일을 서버에서 가져옵니다. 채널 운영·관리 권한을 확인하는 체크와 신청 사유가 필수이며 이메일 인증만으로 채널 소유권이 입증되지는 않습니다. 모든 신청자의 동일 정규화 핸들에 대해 신청일 기준 **한국 시간의 달력 1개월**을 적용합니다. 핸들의 대소문자·Unicode NFC와 URL 탭/쿼리 표기 차이를 정리하며, 검토 중에는 기간이 지나도 중복 신청을 받지 않습니다. 신청자는 본인 내역만 볼 수 있습니다.

승인 시 추가·삭제·숨김 변경과 처리 결과·메일 발송 대기를 한 트랜잭션으로 저장합니다. 삭제됐던 채널의 추가 승인은 기존 채널을 복구하고 표시하며 개별 영상 설정은 유지합니다. 반려 사유는 필수이고 신청자 결과 메일과 내역에 그대로 포함됩니다. 신청 접수 알림은 기본 관리자 `kyoungsoo@futureworkers.club`, 결과 메일은 인증된 신청 이메일로 보냅니다. 관리자는 처리 완료된 신청의 **결과 메일 다시 보내기**를 사용할 수 있습니다.

메일 발송은 비공개 outbox → 매분 Cron → `channel-request-mail` Edge Function → 기존 Resend 설정을 사용합니다. 비밀은 Vault와 서버 환경에만 저장합니다. Edge Function은 전용 비밀 헤더와 서비스 전용 RPC로 인증합니다. 임대·최대 8회 재시도·23시간 제한과 Resend idempotency 키로 중복 발송을 억제합니다. 화면의 ‘발송 완료’는 메일 서비스의 접수 완료이며 수신함 도착을 의미하지 않습니다. 발송 실패 시 처리 결과는 보존되고 관리자가 재발송할 수 있습니다.

신규 스키마는 `channel_requests`, `channel_request_mail_worker`, `shorts_library` 마이그레이션에 있습니다. `npm test`는 권한·개인 내역 격리·한 달 제한·승인 원자성·반려 내용·메일 임대/재시도·쇼츠 분리 관리를 확인하며, `npm run test:requests`는 실제 Chrome의 신청·처리·재신청 차단·쇼츠 재생·숨김·모바일·로그아웃 후 개인정보 제거를 검증합니다.

메일 처리 참고: [Supabase 이메일](https://supabase.com/docs/guides/functions/examples/send-emails), [Edge Function 스케줄](https://supabase.com/docs/guides/functions/schedule-functions), [Resend 중복 방지](https://resend.com/docs/dashboard/emails/idempotency-keys).

## 롱폼 영상 갱신

API 키 없이 공개 영상 탭의 최근 목록을 재수집하려면 아래 명령을 실행합니다. 전체 채널을 재수집하며 실패한 채널의 기존 영상은 보존합니다.

```sh
node scripts/collect-public-videos.mjs
node scripts/finalize-data.mjs
npm run build
```

`finalize-data.mjs`는 원래의 `data/subscriptions.json`이 로컬에 있을 때 구독자 수를 보완합니다. 원본이 없는 체크아웃에서는 기존 공개 채널 정보를 보존합니다.

공식 API로 정확한 날짜·영상 길이·조회수를 갱신하고 Supabase에 함께 저장하려면 환경 변수 `YOUTUBE_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`를 설정하고 다음을 실행합니다. 비밀 값은 커밋하지 않습니다.

```sh
npm run sync
npm run build
```

`FULL_SYNC=1`이면 채널별 업로드 재생목록의 모든 페이지를 순회합니다. API 할당량을 사용할 수 있으므로 기본값은 최근 50개입니다. 동기화가 끝난 뒤 `dist/`의 파일을 저장소 `channels/`에 반영하면 기존 GitHub Pages 게시 흐름으로 배포됩니다.

서비스 역할 키가 있는 공식 API 동기화는 현재 Supabase에 등록된 활성 채널을 읽으므로 관리자가 추가한 채널도 수집 대상에 포함됩니다. 갱신 시 기존 채널 삭제·영상 공개 설정을 유지합니다. 데이터 동기화 결과는 공개 API에 바로 반영되며, 화면 코드 변경 시에만 GitHub Pages 재배포가 필요합니다.

구현에 사용한 공식 문서: [YouTube 업로드 재생목록](https://developers.google.com/youtube/data/reference/rest/v3/playlistItems), [Supabase 이메일 OTP](https://supabase.com/docs/reference/javascript/auth-signinwithotp), [코드 검증](https://supabase.com/docs/reference/javascript/auth-verifyotp).
