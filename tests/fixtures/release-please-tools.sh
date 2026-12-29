#!/usr/bin/env bash
set -euo pipefail

case "$(basename "$0")" in
  date)
    if [[ "$#" == 2 ]]; then
      exec "$TEST_DATE_BIN" "$1" -d "$TEST_NOW" "$2"
    fi
    exec "$TEST_DATE_BIN" "$@"
    ;;
  npx)
    while [[ "$#" -ge 2 ]]; do
      if [[ "$1" == --release-as ]]; then
        printf '%s\n' "$2"
        exit 0
      fi
      shift
    done
    ;;
  gh)
    case "$1 $2" in
      "pr list")
        while [[ "$#" -ge 2 ]]; do
          if [[ "$1" == --jq ]]; then
            jq -c "$2" <<< "$TEST_OPEN_PRS"
            exit 0
          fi
          shift
        done
        ;;
      "api repos/test/repo/git/matching-refs/tags/"*)
        jq -c --arg prefix "${2#repos/test/repo/git/matching-refs/tags/}" \
          '[.[] | select(startswith($prefix)) | {ref: ("refs/tags/" + .)}]' <<< "$TEST_TAGS"
        exit 0
        ;;
      "api repos/test/repo/commits/"*)
        if [[ "$#" == 2 ]]; then
          jq -nc --arg sha "$GITHUB_SHA" --arg date "$TEST_NOW" \
            '{sha: $sha, commit: {committer: {date: $date}}}'
        else
          printf '%s\n' "$TEST_MANIFEST_CHANGED"
        fi
        exit 0
        ;;
      "api repos/test/repo/contents/.release-please-manifest.json?"*)
        jq -nc --arg version "$TEST_VERSION" '{".": $version}' | base64
        exit 0
        ;;
      "api repos/test/repo/git/ref/tags/$TEST_EXPECTED_TAG")
        if jq -e --arg tag "$TEST_EXPECTED_TAG" 'index($tag) != null' <<< "$TEST_TAGS" >/dev/null; then
          exit 0
        fi
        printf 'gh: Not Found (HTTP %s)\n' "$TEST_HTTP_STATUS" >&2
        exit 1
        ;;
      "release create")
        [[ "$3" == "$TEST_EXPECTED_TAG" ]]
        printf '%s\n' "$3"
        exit 0
        ;;
    esac
    ;;
esac

printf 'Unexpected call to %s\n' "$0" >&2
exit 2
