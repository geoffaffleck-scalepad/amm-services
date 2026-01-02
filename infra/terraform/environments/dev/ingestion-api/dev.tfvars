############################################################
# Dev environment values (Cognito JWT authorizer for API)
#
# This enables JWT auth for the /v1/enrollment-tokens* routes.
############################################################

# Use the Cognito user pool issuer URL as the JWT issuer.
cognito_issuer = "https://cognito-idp.us-east-2.amazonaws.com/us-east-2_vE1jyWqBn"

# Use the app client id as the expected JWT audience (aud).
cognito_app_client_id = "jldhekp64brvnlq5lp0t7bo91"

# These are the actual variables consumed by the API Gateway JWT authorizer
# wiring in `modules/stateless/agent_api`.
enrollment_tokens_jwt_issuer   = "https://cognito-idp.us-east-2.amazonaws.com/us-east-2_vE1jyWqBn"
enrollment_tokens_jwt_audience = "jldhekp64brvnlq5lp0t7bo91"

# Included for completeness (not currently referenced by this Terraform).
cognito_user_pool_id = "us-east-2_vE1jyWqBn"
