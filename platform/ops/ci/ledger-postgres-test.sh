#!/usr/bin/env bash
# Run the ledger contract against a new synthetic PostgreSQL cluster only.
set -euo pipefail
umask 077
root="$(cd "$(dirname "$0")/../../.." && pwd -P)"
pg_bin="${TH_TEST_PG_BIN:-$(pg_config --bindir)}"
export PATH="$pg_bin:$PATH"

fixture="$(mktemp -d)"
operator=()
if [[ "$(id -u)" == 0 ]]; then
  chown postgres "$fixture"
  operator=(runuser -u postgres --)
fi
shutdown() {
  if ! "${operator[@]}" pg_ctl -D "$fixture/data" -m fast -w stop >/dev/null 2>&1; then
    if [[ -f "$fixture/data/postmaster.pid" ]]; then
      printf 'PostgreSQL fixture shutdown failed; private data retained at %s\n' "$fixture" >&2
      return
    fi
  fi
  rm -rf -- "$fixture"
}
trap shutdown EXIT

unset PGHOSTADDR PGDATABASE PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSFILE
export PGHOST=127.0.0.1 PGUSER=ledger_fixture PGSSLMODE=disable
PGPORT="$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')"
PGPASSWORD="$(openssl rand -hex 24)"
export PGPORT PGPASSWORD
printf '%s\n' "$PGPASSWORD" > "$fixture/password"
if (( ${#operator[@]} )); then chown postgres "$fixture/password"; fi

share=()
if [[ -n "${TH_TEST_PG_SHARE:-}" ]]; then share=(-L "$TH_TEST_PG_SHARE"); fi
"${operator[@]}" initdb -D "$fixture/data" --no-locale -E UTF8 --auth=scram-sha-256 \
  --username="$PGUSER" --pwfile="$fixture/password" "${share[@]}" >/dev/null
rm -- "$fixture/password"
"${operator[@]}" pg_ctl -D "$fixture/data" -l "$fixture/postgres.log" \
  -o "-h 127.0.0.1 -k '' -p $PGPORT" -w start >/dev/null

for name in ledger ledger_restore ledger_bad_label ledger_bad_amount ledger_unbalanced; do
  createdb --no-password "tickethive_${name}_test"
done

cd "$root/platform"
cargo test --locked -p tickethive-ledger --test postgres_journal real_postgres_journal_contract_and_restore -- --ignored --nocapture
"${operator[@]}" pg_ctl -D "$fixture/data" -m fast -w restart >/dev/null
cargo test --locked -p tickethive-ledger --test postgres_journal postgres_restart_preserves_replay_and_idempotency -- --ignored --nocapture
