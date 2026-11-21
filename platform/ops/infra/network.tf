# TicketHive infra — network: af-south-1 primary + EU DR skeleton (S1)

/* ---- primary: af-south-1 (Cape Town) ---- */

resource "aws_vpc" "primary" {
  provider             = aws
  cidr_block           = "10.40.0.0/16"
  enable_dns_support   = true
  enable_dns_hostnames = true
  tags                 = merge(var.tags, { Name = "tickethive-${var.environment}-vpc", env = var.environment })
}

resource "aws_subnet" "private" {
  provider          = aws
  count             = 2
  vpc_id            = aws_vpc.primary.id
  cidr_block        = cidrsubnet(aws_vpc.primary.cidr_block, 4, count.index)
  availability_zone = data.aws_availability_zones.primary.names[count.index]
  tags              = merge(var.tags, { Name = "tickethive-${var.environment}-private-${count.index}", env = var.environment })
}

resource "aws_subnet" "public" {
  provider          = aws
  count             = 2
  vpc_id            = aws_vpc.primary.id
  cidr_block        = cidrsubnet(aws_vpc.primary.cidr_block, 4, count.index + 8)
  availability_zone = data.aws_availability_zones.primary.names[count.index]
  tags              = merge(var.tags, { Name = "tickethive-${var.environment}-public-${count.index}", env = var.environment })
}

data "aws_availability_zones" "primary" {
  provider = aws
  state    = "available"
}

resource "aws_internet_gateway" "primary" {
  provider = aws
  vpc_id   = aws_vpc.primary.id
  tags     = merge(var.tags, { Name = "tickethive-${var.environment}-igw" })
}

resource "aws_nat_gateway" "primary" {
  provider      = aws
  count         = 1 # staging: single NAT; production adds per-AZ NAT
  allocation_id = aws_eip.nat[0].id
  subnet_id     = aws_subnet.public[0].id
  tags          = merge(var.tags, { Name = "tickethive-${var.environment}-nat" })
}

resource "aws_eip" "nat" {
  provider = aws
  count    = 1
  domain   = "vpc"
  tags     = merge(var.tags, { Name = "tickethive-${var.environment}-nat-eip" })
}

resource "aws_route_table" "private" {
  provider = aws
  vpc_id   = aws_vpc.primary.id
  route {
    cidr_block     = "0.0.0.0/0"
    nat_gateway_id = aws_nat_gateway.primary[0].id
  }
  tags = merge(var.tags, { Name = "tickethive-${var.environment}-private-rt" })
}

resource "aws_route_table_association" "private" {
  provider       = aws
  count          = length(aws_subnet.private)
  subnet_id      = aws_subnet.private[count.index].id
  route_table_id = aws_route_table.private.id
}

resource "aws_route_table" "public" {
  provider = aws
  vpc_id   = aws_vpc.primary.id
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.primary.id
  }
  tags = merge(var.tags, { Name = "tickethive-${var.environment}-public-rt" })
}

resource "aws_route_table_association" "public" {
  provider       = aws
  count          = length(aws_subnet.public)
  subnet_id      = aws_subnet.public[count.index].id
  route_table_id = aws_route_table.public.id
}

/* ---- DR: EU region skeleton (encrypted backup custody; compute DR is a
 * post-GA decision — S1 delivers the backup pipeline only, per ops/README) ---- */

resource "aws_vpc" "eu_dr" {
  provider   = aws.eu_dr
  cidr_block = "10.41.0.0/16"
  tags       = merge(var.tags, { Name = "tickethive-${var.environment}-dr-vpc", env = var.environment, role = "dr-backup-custody" })
}
