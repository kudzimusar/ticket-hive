# TicketHive infra — the ledger: RDS PostgreSQL + EU encrypted backup custody (S1)
# Rule R3: PostgreSQL is the sole financial authority. SQLite projects at the
# venue edge; money is created here only.

resource "aws_kms_key" "ledger_primary" {
  provider                = aws
  description             = "tickethive ${var.environment} ledger storage encryption"
  deletion_window_in_days = 30
  enable_key_rotation     = true
  tags                    = merge(var.tags, { Name = "tickethive-${var.environment}-ledger-kms" })
}

resource "aws_kms_alias" "ledger_primary" {
  provider      = aws
  name          = "alias/tickethive-${var.environment}-ledger"
  target_key_id = aws_kms_key.ledger_primary.key_id
}

resource "aws_kms_key" "ledger_dr" {
  provider                = aws.eu_dr
  description             = "tickethive ${var.environment} DR backup custody (EU)"
  deletion_window_in_days = 30
  enable_key_rotation     = true
  tags                    = merge(var.tags, { Name = "tickethive-${var.environment}-dr-kms" })
}

resource "aws_db_subnet_group" "ledger" {
  provider = aws
  name     = "tickethive-${var.environment}-ledger"
  subnet_ids = aws_subnet.private[*].id
  tags      = var.tags
}

resource "aws_db_parameter_group" "ledger" {
  provider = aws
  name     = "tickethive-${var.environment}-ledger"
  family   = "postgres17"

  parameter {
    name  = "log_min_duration_statement"
    value = "500" # slow-query floor: anything ≥500ms is a burst anomaly
  }
  tags = var.tags
}

resource "aws_db_instance" "ledger" {
  provider                    = aws
  identifier                  = "tickethive-${var.environment}-ledger"
  engine                      = "postgres"
  engine_version              = "17"
  instance_class              = var.db_instance_class
  allocated_storage           = var.db_allocated_storage_gb
  storage_encrypted           = true
  kms_key_id                  = aws_kms_key.ledger_primary.arn
  db_name                     = var.ledger_db_name
  username                    = "tickethive_app"
  manage_master_user_password = true # Secrets Manager, never in-tree
  db_subnet_group_name        = aws_db_subnet_group.ledger.name
  parameter_group_name        = aws_db_parameter_group.ledger.name
  multi_az                    = var.environment == "production"
  backup_retention_period     = var.dr_backup_retention_days
  deletion_protection         = var.environment == "production"
  skip_final_snapshot         = var.environment != "production"
  final_snapshot_identifier   = var.environment == "production" ? "tickethive-${var.environment}-final" : null
  tags                        = merge(var.tags, { role = "ledger-authority" })
}

# Cross-region encrypted snapshot copy — EU DR custody (ops/README: "EU region
# with encrypted backup custody"). Runs nightly; restores are tested in S8's
# DR drill before the MVP cut.
resource "aws_db_instance_automated_backups_replication" "eu_dr" {
  provider               = aws.eu_dr
  source_db_arn          = aws_db_instance.ledger.arn
  kms_key_id             = aws_kms_key.ledger_dr.arn
  retention_period       = var.dr_backup_retention_days
  depends_on             = [aws_db_instance.ledger]
}
