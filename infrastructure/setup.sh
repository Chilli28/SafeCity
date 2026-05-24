#!/usr/bin/env bash
set -euo pipefail

REGION="${AWS_REGION:-ap-south-1}"
APP_NAME="safecity"
BUCKET_NAME="${S3_BUCKET_NAME:-safecity-frontend-${AWS_ACCOUNT_ID:-000000000000}}"
AMI_ID="${AMI_ID:-ami-0f5ee92e2d63afc18}"

VPC_ID=$(aws ec2 describe-vpcs --region "$REGION" --filters Name=isDefault,Values=true --query 'Vpcs[0].VpcId' --output text)
SUBNET_ID=$(aws ec2 describe-subnets --region "$REGION" --filters Name=vpc-id,Values="$VPC_ID" --query 'Subnets[0].SubnetId' --output text)
SUBNET_IDS=$(aws ec2 describe-subnets --region "$REGION" --filters Name=vpc-id,Values="$VPC_ID" --query 'Subnets[].SubnetId' --output text | tr '\t' ' ')

EC2_SG_ID=$(aws ec2 create-security-group --region "$REGION" --group-name "$APP_NAME-ec2-sg" --description "SafeCity EC2 security group" --vpc-id "$VPC_ID" --query 'GroupId' --output text)
VALKEY_SG_ID=$(aws ec2 create-security-group --region "$REGION" --group-name "$APP_NAME-valkey-sg" --description "SafeCity Valkey security group" --vpc-id "$VPC_ID" --query 'GroupId' --output text)

aws ec2 authorize-security-group-ingress --region "$REGION" --group-id "$EC2_SG_ID" --protocol tcp --port 3000 --cidr 0.0.0.0/0
aws ec2 authorize-security-group-ingress --region "$REGION" --group-id "$EC2_SG_ID" --protocol tcp --port 22 --cidr 0.0.0.0/0
aws ec2 authorize-security-group-ingress --region "$REGION" --group-id "$VALKEY_SG_ID" --protocol tcp --port 6379 --source-group "$EC2_SG_ID"

aws elasticache create-serverless-cache \
  --region "$REGION" \
  --serverless-cache-name "$APP_NAME-cache" \
  --engine valkey \
  --major-engine-version 9 \
  --cache-usage-limits DataStorage={Maximum=20,Minimum=1,Unit=GB},ECPUPerSecond={Maximum=1000,Minimum=100} \
  --security-group-ids "$VALKEY_SG_ID" \
  --subnet-ids $SUBNET_IDS \
  --network-type ipv4

aws ec2 run-instances \
  --region "$REGION" \
  --image-id "$AMI_ID" \
  --instance-type t3.micro \
  --subnet-id "$SUBNET_ID" \
  --security-group-ids "$EC2_SG_ID" \
  --tag-specifications "ResourceType=instance,Tags=[{Key=Name,Value=$APP_NAME-backend}]"

aws s3api create-bucket --region "$REGION" --bucket "$BUCKET_NAME" --create-bucket-configuration LocationConstraint="$REGION"
aws s3 sync ../frontend/dist "s3://$BUCKET_NAME" --delete

cat > dist-config.json <<EOF
{
  "CallerReference": "safecity-$(date +%s)",
  "Comment": "SafeCity frontend distribution",
  "DefaultRootObject": "index.html",
  "Origins": {
    "Quantity": 1,
    "Items": [
      {
        "Id": "${BUCKET_NAME}",
        "DomainName": "${BUCKET_NAME}.s3.amazonaws.com",
        "OriginPath": "",
        "CustomHeaders": { "Quantity": 0 },
        "S3OriginConfig": { "OriginAccessIdentity": "" }
      }
    ]
  },
  "OriginGroups": { "Quantity": 0 },
  "DefaultCacheBehavior": {
    "TargetOriginId": "${BUCKET_NAME}",
    "ViewerProtocolPolicy": "redirect-to-https",
    "AllowedMethods": {
      "Quantity": 2,
      "Items": ["HEAD", "GET"],
      "CachedMethods": { "Quantity": 2, "Items": ["HEAD", "GET"] }
    },
    "Compress": true,
    "ForwardedValues": {
      "QueryString": false,
      "Cookies": { "Forward": "none" },
      "Headers": { "Quantity": 0 },
      "QueryStringCacheKeys": { "Quantity": 0 }
    },
    "MinTTL": 0,
    "DefaultTTL": 86400,
    "MaxTTL": 31536000,
    "TrustedSigners": { "Enabled": false, "Quantity": 0 },
    "FieldLevelEncryptionId": ""
  },
  "CacheBehaviors": { "Quantity": 0 },
  "CustomErrorResponses": { "Quantity": 2, "Items": [
    { "ErrorCode": 403, "ResponsePagePath": "/index.html", "ResponseCode": "200", "ErrorCachingMinTTL": 0 },
    { "ErrorCode": 404, "ResponsePagePath": "/index.html", "ResponseCode": "200", "ErrorCachingMinTTL": 0 }
  ]},
  "Enabled": true,
  "PriceClass": "PriceClass_100",
  "ViewerCertificate": { "CloudFrontDefaultCertificate": true },
  "Restrictions": { "GeoRestriction": { "RestrictionType": "none", "Quantity": 0 } },
  "HttpVersion": "http2",
  "IsIPV6Enabled": true
}
EOF

aws cloudfront create-distribution --distribution-config file://dist-config.json
