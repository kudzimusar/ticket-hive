# TicketHive infra — observability: the on-sale window alarms (S1)
# View 16: on-sale availability 99.99% · checkout p95 < 1.5s. Alarms page
# on-call at GA; in staging they prove the monitoring path works.

resource "aws_cloudwatch_metric_alarm" "origin_5xx" {
  provider          = aws
  alarm_name        = "tickethive-${var.environment}-origin-5xx"
  alarm_description = "Origin 5xx rate — on-sale availability floor (view 16)"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name          = "HTTPCode_Target_5XX_Count"
  namespace            = "AWS/ApplicationELB"
  period               = 60
  statistic            = "Sum"
  threshold            = 5
  dimensions = {
    LoadBalancer = aws_lb.app.arn_suffix
  }
  alarm_actions = [aws_sns_topic.alarms.arn]
  ok_actions    = [aws_sns_topic.alarms.arn]
  tags          = var.tags
}

resource "aws_cloudwatch_metric_alarm" "task_cpu" {
  provider            = aws
  alarm_name          = "tickethive-${var.environment}-cpu"
  alarm_description   = "Sustained task CPU — burst saturation early indicator"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 3
  metric_name         = "CPUUtilization"
  namespace           = "AWS/ECS"
  period              = 60
  statistic           = "Average"
  threshold           = 80
  dimensions = {
    ClusterName = aws_ecs_cluster.app.name
    ServiceName = aws_ecs_service.app.name
  }
  alarm_actions = [aws_sns_topic.alarms.arn]
  tags          = var.tags
}

resource "aws_sns_topic" "alarms" {
  provider = aws
  name     = "tickethive-${var.environment}-alarms"
  tags     = var.tags
}

resource "aws_sns_topic_subscription" "email" {
  provider  = aws
  topic_arn = aws_sns_topic.alarms.arn
  protocol  = "email"
  endpoint  = var.alarm_email
}
