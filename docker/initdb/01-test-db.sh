#!/bin/sh
set -eu

# Runs only when the postgres data volume is initialized for the first time.
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
  CREATE DATABASE zblog_test OWNER $POSTGRES_USER;
EOSQL
