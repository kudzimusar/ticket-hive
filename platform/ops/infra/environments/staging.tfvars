# TicketHive staging environment (S1 target — af-south-1)
environment = "staging"

# Images land from ci.yml on first push to main (ECR build job)
app_image_web    = "ACCOUNT_ID.dkr.ecr.af-south-1.amazonaws.com/tickethive/web:main"
app_image_engine = "ACCOUNT_ID.dkr.ecr.af-south-1.amazonaws.com/tickethive/engine:main"

db_instance_class       = "db.t4g.medium"
db_allocated_storage_gb = 50
service_desired_count   = 2
task_cpu                = 1024
task_memory_mb          = 2048
waf_rate_limit_per_ip   = 2000
alarm_email             = "oncall@tickethive.africa"
dr_backup_retention_days = 35
