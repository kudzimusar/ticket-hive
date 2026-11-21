# TicketHive infra — providers and backend (S1)
terraform {
  required_version = ">= 1.9.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.60"
    }
  }

  # backend per environment:
  #   terraform init -backend-config=envs/<env>.backend.hcl
  # (S3 backend, DynamoDB state lock — bucket created owner-side first)
  backend "s3" {
    key    = "tickethive/terraform.tfstate"
    region = "af-south-1"
  }
}

# Primary region — Cape Town (ops/README deploy topology)
provider "aws" {
  region = "af-south-1"
}

# DR region — EU, encrypted backup custody
provider "aws" {
  alias  = "eu_dr"
  region = "eu-central-1"
}
