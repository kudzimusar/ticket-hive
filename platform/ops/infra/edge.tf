# TicketHive infra — edge: CloudFront + WAF (the burst absorber) + assets (S1)
# Floor I row 8: "CDN-served queue page; origin never sees the crowd". The
# waiting room (engine, metered Smart Queue) bounds origin transactions; WAF
# rate rules bound the raw request floor per IP.

resource "aws_s3_bucket" "assets" {
  provider = aws
  bucket   = "tickethive-${var.environment}-assets-af-south-1"
  tags     = var.tags
}

resource "aws_cloudfront_distribution" "app" {
  provider     = aws
  enabled      = true
  comment      = "tickethive ${var.environment} — edge queue + cache, bounded admission to origin"
  price_class  = "PriceClass_100" # Africa + EU edges only

  origin {
    domain_name   = aws_lb.app.dns_name
    origin_id     = "alb"
    custom_origin_config {
      origin_protocol_policy = "https-only"
      http_port              = 80
      https_port             = 443
      origin_ssl_protocols   = ["TLSv1.2"]
    }
  }

  origin {
    domain_name = aws_s3_bucket.assets.bucket_regional_domain_name
    origin_id   = "assets"
  }

  default_behavior {
    target_origin_id       = "alb"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true
    # checkout paths must never be cached — only static assets and the
    # queue page shell may sit at the edge
    cache_policy_id        = "658327ea-f89d-4fab-a63d-7e88639e58f6" # AWS managed CachingDisabled
    origin_request_policy_id = "b689b0a8-53d0-40ab-baf2-68738e296648" # AllViewerExceptHostHeader
  }

  ordered_cache_behavior {
    path_pattern           = "/_next/static/*"
    target_origin_id       = "assets"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true
    cache_policy_id        = "658327ea-f89d-4fab-a63d-7e88639e58f6" # CachingDisabled until the asset pipeline lands (S2)
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = true # custom cert + Route53 at owner-side landing
  }

  tags = var.tags
}

resource "aws_wafv2_web_acl" "edge" {
  provider = aws
  name     = "tickethive-${var.environment}-edge"
  scope    = "CLOUDFRONT"
  default_action {
    allow {}
  }

  rule {
    name     = "rate-limit-per-ip"
    priority = 1
    action {
      block {}
    }
    statement {
      rate_based_statement {
        limit              = var.waf_rate_limit_per_ip
        aggregate_key_type = "IP"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "tickethive-edge-rate-limit"
      sampled_requests_enabled   = true
    }
  }

  rule {
    name     = "known-bots-managed"
    priority = 2
    override_action {
      none {}
    }
    statement {
      managed_rule_group_statement {
        vendor_name = "AWS"
        name        = "AWSManagedRulesBotControlRuleSet"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "tickethive-edge-bot-control"
      sampled_requests_enabled   = true
    }
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = "tickethive-edge"
    sampled_requests_enabled   = true
  }

  tags = var.tags
}

resource "aws_wafv2_web_acl_association" "edge" {
  provider       = aws
  resource_arn   = aws_cloudfront_distribution.app.arn
  web_acl_arn    = aws_wafv2_web_acl.edge.arn
}
