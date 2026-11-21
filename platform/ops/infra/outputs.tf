# TicketHive infra — outputs (S1)
output "cloudfront_domain" {
  description = "The edge hostname — CNAME staging.tickethive.africa → this (Route53 at owner-side landing)"
  value       = aws_cloudfront_distribution.app.domain_name
}

output "ledger_endpoint" {
  description = "RDS PostgreSQL endpoint — the financial authority (Rule R3)"
  value       = aws_db_instance.ledger.address
}

output "alb_dns" {
  description = "Internal origin ALB (CloudFront forwards here)"
  value       = aws_lb.app.dns_name
}

output "ecs_service_name" {
  value = aws_ecs_service.app.name
}

output "dr_backup_replication" {
  description = "EU (eu-central-1) encrypted snapshot replication — restore drills run in S8 before the MVP cut"
  value       = "eu-central-1 · ${var.dr_backup_retention_days}d retention · KMS ${aws_kms_key.ledger_dr.key_id}"
}
