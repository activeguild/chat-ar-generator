// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

import { createsPullRequest, REVIEW_MESSAGE } from './review-after-pr.ts';

vi.mock('node:fs');

const bash = (command: unknown) => JSON.stringify({ tool_name: 'Bash', tool_input: { command } });
const tool = (name: unknown) => JSON.stringify({ tool_name: name, tool_input: {} });

async function load(stdin = '{}') {
  vi.resetModules();
  vi.mocked(readFileSync).mockReturnValue(stdin);
  return import('./review-after-pr.ts');
}

describe('review-after-pr', () => {
  describe('createsPullRequest', () => {
    it.each([
      'gh pr create --draft --title x --body y',
      'cd repo && gh  pr  create -d',
      'gh api repos/o/r/pulls -f title=x -f head=b -f base=main -F draft=true',
      'gh api repos/o/r/pulls -F draft=true',
      'gh api repos/o/r/pulls --field title=x',
      'gh api repos/o/r/pulls --raw-field title=x',
      'gh api repos/o/r/pulls --input body.json',
      "gh api 'repos/o/r/pulls' -f title=x",
      'gh api "repos/o/r/pulls" -f title=x',
      'gh api /repos/o/r/pulls -f title=x',
      'gh api -X POST repos/o/r/pulls',
      'gh api --method POST repos/o/r/pulls',
      'gh api --method=POST repos/o/r/pulls',
      'gh api -XPOST repos/o/r/pulls',
      'gh api repos/o/r/pulls -X post',
      'gh api repos/o/r/pulls -f title=x --jq .html_url',
      'GH_REPO=o/r gh pr create',
      'A=1 B=2 gh pr create',
      'env GH_REPO=o/r gh pr create',
      'command gh pr create',
      '(gh pr create)',
      'gh -R o/r pr create',
      'gh --repo o/r pr create',
      'gh --repo=o/r pr create',
      'gh -R o/r --repo=o/r api repos/o/r/pulls -f title=x',
    ])('%s は PR の作成とみなす', (command) => {
      expect(createsPullRequest(bash(command))).toBe(true);
    });

    it.each([
      'gh pr view 1',
      'gh pr list',
      'gh prcreate',
      'echo gh pr created',
      'gh api repos/o/r/pulls',
      'gh api repos/o/r/pulls?state=open',
      'gh api -X GET repos/o/r/pulls -f state=open',
      'gh api --method GET repos/o/r/pulls -f state=open',
      'gh api --method=get repos/o/r/pulls -f state=open',
      'gh api repos/o/r/pulls/28 -X PATCH -f draft=false',
      'gh api repos/o/r/pulls/28/comments -f body=x',
      'gh api repos/o/r/pulls/28/ccr/ready_for_review -X POST',
      'gh api repos/o/r/pullsx -f title=x',
      'gh api repos/o/r/issues -f title=x',
      'gh api repos/o/pulls -f title=x',
      'curl -X POST https://api.github.com/repos/o/r/pulls -d x',
      'gh apix repos/o/r/pulls -f title=x',
      'xgh api repos/o/r/pulls -f title=x',
      'gh api repos/o/r/pulls -fx',
      'gh pr create --help',
      'gh pr create -h',
      'gh api repos/o/r/pulls -f title=x --help',
      "cat <<'EOF' > a.sh\ngh pr create\nEOF",
      'X=1 echo gh pr create',
      'env',
      'gh -R',
      'gh --repo',
    ])('%s は PR の作成とみなさない', (command) => {
      expect(createsPullRequest(bash(command))).toBe(false);
    });

    it.each(['mcp__github__create_pull_request', 'mcp__github-enterprise__create_pull_request'])(
      'MCP の %s は PR の作成とみなす',
      (name) => {
        expect(createsPullRequest(tool(name))).toBe(true);
      },
    );

    it.each([
      'mcp__github__create_pull_request_review',
      'mcp__github__update_pull_request',
      'create_pull_request',
      'Bash',
      'Edit',
    ])('%s（コマンドなし）は PR の作成とみなさない', (name) => {
      expect(createsPullRequest(tool(name))).toBe(false);
    });

    it('Bash 以外のツールの command は見ない', () => {
      const stdin = JSON.stringify({
        tool_name: 'Write',
        tool_input: { command: 'gh pr create' },
      });

      expect(createsPullRequest(stdin)).toBe(false);
    });

    it.each([
      ['JSON でない', 'not json'],
      ['null', 'null'],
      ['tool_name が無い', '{"tool_input":{"command":"gh pr create"}}'],
      ['command が文字列でない', bash(['gh pr create'])],
    ])('入力が想定外（%s）なら PR の作成とみなさない', (_name, stdin) => {
      expect(createsPullRequest(stdin)).toBe(false);
    });
  });

  describe('フックとしての実行', () => {
    it('PR を作ったら、/code-review の実行を促す文脈を stdout に出す', async () => {
      const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

      const { REVIEW_MESSAGE: message } = await load(bash('gh pr create'));

      expect(readFileSync).toHaveBeenCalledWith(0, 'utf8');
      expect(stdout).toHaveBeenCalledTimes(1);
      expect(JSON.parse(String(stdout.mock.calls[0]?.[0]))).toEqual({
        hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: message },
      });
    });

    it('PR を作っていなければ何も出さない', async () => {
      const stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true);

      await load(bash('gh pr view 1'));

      expect(stdout).not.toHaveBeenCalled();
    });
  });

  it('促す内容は、PR の後の最後の確認として /code-review を high で 1 回流し、important は修正の差分のレビューと QA を経て直すこと', () => {
    expect(REVIEW_MESSAGE).toBe(
      'PR を作りました。CLAUDE.md の開発の流れ「PR 後のコードレビュー」のとおり、最後の確認として、ユーザーに確かめずに `/code-review high`（対象はこの PR の差分）を 1 回実行してください。重大な指摘（important）が出たら、直す前の HEAD の SHA を控えてから直し、検証 → コミット → 修正の差分だけのレビュー（`/code-review high {控えた SHA}..HEAD`。important が 0 になるまで）→ 直した所に関係する QA 項目と P0（QA チェックリストが無ければ `/qa-plan` で作る。Tier none なら QA は無い）→ push の順に進めてください。レビューの前には毎回すべての変更をコミットしてください。important が 0 になるまでドラフトを外さないでください。',
    );
  });
});
