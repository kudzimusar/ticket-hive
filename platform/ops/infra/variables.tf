# TicketHive infra — environment parameters (S1)
variable "environment" {
  description = "staging | production"
  type        = string

  validation {
    condition     = contains(["staging", "production"], var.environment)
    error_message = "environment must be staging or production."
  }
}

variable "app_image_web" {
  description = "ECR image for the Next.js web app (built by ci.yml, pushed on merge to main)"
  type        = string
}

variable "app_image_engine" {
  description = "ECR image for engine-core (built by ci.yml)"
  type        = string
}

variable "db_instance_class" {
  description = "RDS PostgreSQL class — the ledger (Rule R3: sole financial authority)"
  type        = string
  default     = "db.t4g.medium"
}

variable "db_allocated_storage_gb" {
  type    = number
  default = 50
}

variable "ledger_db_name" {
  type    = string
  default = "tickethive_ledger"
}

variable "service_desired_count" {
  description = "Fargate task count (web+engine service)"
  type        = number
  default     = 2
}

variable "task_cpu" {
  type    = number
  default = 1024
}

variable "task_memory_mb" {
  type    = number
  default = 2048
}

variable "waf_rate_limit_per_ip" {
  description = "Requests per 5 min per IP at the edge — bot defense floor I row 8 (the waiting room bounds what reaches origin)"
  type        = number
  default     = 2000
}

variable "alarm_email" {
  description = "CloudWatch alarm notifications (on-call rotation from GA)"
  type        = string
}

variable "dr_backup_retention_days" {
  description = "EU backup custody retention (encrypted)"
  type        = number
  default     = 35
}

variable "tags" {
  description = "Resource tags — carried on everything"
  type        = map(string)
  default = {
    project     = "tickethive"
    governed-by = "phase1-master-plan"
  }
}
