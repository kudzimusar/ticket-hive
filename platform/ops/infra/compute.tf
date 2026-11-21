# TicketHive infra — compute: ECS Fargate (web + engine-core), ALB (S1)
# One service, two containers per task: web (Next.js :3000) + engine-core
# (:3021, loopback within the task). The engine writes to the RDS ledger;
# scale-out adds tasks behind the ALB. S3 deploys the built images via ci.yml.

resource "aws_ecs_cluster" "app" {
  provider = aws
  name     = "tickethive-${var.environment}"
  tags     = var.tags

  setting {
    name  = "containerInsights"
    value = "enabled"
  }
}

resource "aws_iam_role" "task_execution" {
  provider           = aws
  name               = "tickethive-${var.environment}-exec"
  assume_role_policy = data.aws_iam_policy_document.ecs_assume.json
  tags               = var.tags
}

data "aws_iam_policy_document" "ecs_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ecs-tasks.amazonaws.com"]
    }
  }
}

resource "aws_iam_role_policy_attachment" "exec" {
  provider   = aws
  role       = aws_iam_role.task_execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_ecs_task_definition" "app" {
  provider             = aws
  family               = "tickethive-${var.environment}"
  requires_compatibilities = ["FARGATE"]
  network_mode         = "awsvpc"
  cpu                  = var.task_cpu
  memory               = var.task_memory_mb
  execution_role_arn   = aws_iam_role.task_execution.arn
  tags                 = var.tags

  container_definitions = jsonencode([
    {
      name      = "web"
      image     = var.app_image_web
      essential = true
      portMappings = [{ containerPort = 3000, protocol = "tcp" }]
      environment = [
        { name = "ENGINE_ORIGIN", value = "http://127.0.0.1:3021" },
        { name = "NODE_ENV", value = "production" },
      ]
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          "awslogs-group"         = "/ecs/tickethive-${var.environment}"
          "awslogs-region"        = "af-south-1"
          "awslogs-stream-prefix" = "web"
        }
      }
    },
    {
      name      = "engine-core"
      image     = var.app_image_engine
      essential = true
      portMappings = [{ containerPort = 3021, protocol = "tcp" }]
      # the ledger DSN comes from Secrets Manager at launch — never in-tree
      # (credential-handoff-runbook.md protocol)
      secrets = [
        {
          name      = "LEDGER_DATABASE_URL"
          valueFrom = "tickethive/${var.environment}/ledger-url"
        },
      ]
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          "awslogs-group"         = "/ecs/tickethive-${var.environment}"
          "awslogs-region"        = "af-south-1"
          "awslogs-stream-prefix" = "engine"
        }
      }
    },
  ])
}

resource "aws_lb" "app" {
  provider     = aws
  name         = "tickethive-${var.environment}"
  internal     = false
  load_balancer_type = "application"
  subnets      = aws_subnet.public[*].id
  tags         = var.tags
}

resource "aws_lb_target_group" "app" {
  provider     = aws
  name         = "tickethive-${var.environment}"
  port         = 3000
  protocol     = "HTTP"
  vpc_id       = aws_vpc.primary.id
  target_type  = "ip"
  health_check {
    path                = "/"
    interval            = 15
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }
  tags = var.tags
}

resource "aws_lb_listener" "http" {
  provider     = aws
  load_balancer_arn = aws_lb.app.arn
  port         = 80
  protocol     = "HTTP"
  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.app.arn
  }
}

resource "aws_ecs_service" "app" {
  provider            = aws
  name                = "tickethive-${var.environment}"
  cluster             = aws_ecs_cluster.app.id
  task_definition     = aws_ecs_task_definition.app.arn
  desired_count       = var.service_desired_count
  launch_type         = "FARGATE"
  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200

  network_configuration {
    subnets          = aws_subnet.private[*].id
    assign_public_ip = false
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.app.arn
    container_name   = "web"
    container_port   = 3000
  }

  tags = var.tags
}

resource "aws_cloudwatch_log_group" "ecs" {
  provider          = aws
  name              = "/ecs/tickethive-${var.environment}"
  retention_in_days = 90
  tags              = var.tags
}
