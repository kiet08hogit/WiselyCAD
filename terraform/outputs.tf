output "vpc_id" {
  description = "VPC that holds the API tasks and the database."
  value       = aws_vpc.main.id
}

output "s3_bucket_name" {
  description = "Private bucket for API object storage."
  value       = aws_s3_bucket.objects.bucket
}

output "rds_address" {
  description = "Hostname of the PostgreSQL instance. It has no public address."
  value       = aws_db_instance.main.address
}

output "rds_port" {
  description = "PostgreSQL port."
  value       = aws_db_instance.main.port
}

output "ecs_cluster_name" {
  description = "ECS cluster that runs the API."
  value       = aws_ecs_cluster.main.name
}

output "ecs_service_name" {
  description = "ECS service that runs the API."
  value       = aws_ecs_service.api.name
}
