#!/usr/bin/env bash
# Local test of the face service with photos from an SMB share.
#
#   face-service/local-smb-test.sh //192.168.1.10/LxSMB/Bilder/Test   start
#   face-service/local-smb-test.sh stop                               stop and forget the share
#
# Model and limits are set in Photoview: Settings > External face recognition.
#
# Mounts the share read-only as Docker volume "pv-smb" at /smb in the local
# Photoview (pvlocal-app) and in the face service (pvfaces), gives the admin
# the folder /smb, scans it and starts the face service. The password is
# asked for and never written to a file; Docker keeps it in the volume's
# options until "stop" removes the volume.
set -euo pipefail

cd "$(dirname "$0")/.."
REPO=$PWD
API=http://localhost:8000/api
KEY=localtestkey

gql() { # token ("-" for none) query
  local cookie=()
  [[ "$1" != "-" ]] && cookie=(-b "auth-token=$1")
  curl -sf -H 'Content-Type: application/json' "${cookie[@]}" \
    --data "$(python3 -c 'import json,sys; print(json.dumps({"query": sys.argv[1]}))' "$2")" "$API/graphql"
}

start_photoview() { # extra docker args
  docker rm -f pvlocal-app >/dev/null 2>&1 || true
  docker run -d --name pvlocal-app --network pvlocal -p 8000:80 \
    -v "$REPO/e2e/photos:/photos" -v "$REPO/local-cache:/photoview-cache" "$@" \
    -e PHOTOVIEW_MEDIA_CACHE=/photoview-cache -e PHOTOVIEW_LISTEN_IP=0.0.0.0 \
    -e PHOTOVIEW_DATABASE_DRIVER=postgres \
    -e 'PHOTOVIEW_POSTGRES_URL=postgresql://photoview:photoview@pvlocal-db:5432/photoview?sslmode=disable' \
    -e PHOTOVIEW_FACE_ENGINE=external -e PHOTOVIEW_FACE_API_KEY=$KEY \
    photoview:sharing >/dev/null
  for _ in $(seq 30); do curl -sf "$API/" -o /dev/null && return; sleep 1; done
}

if [[ "${1:-}" == "stop" ]]; then
  docker rm -f pvfaces >/dev/null 2>&1 || true
  start_photoview
  docker volume rm pv-smb >/dev/null 2>&1 || true
  echo "Face service stopped, share unmounted. Photos from /smb stay in the database until the next scan of admin removes them."
  exit 0
fi

SHARE=${1:?usage: $0 //server/share[/folder] | stop}
SHARE=${SHARE//\\//}            # \\server\share -> //server/share
[[ "$SHARE" == //* ]] || { echo "the share must look like //server/share/folder"; exit 1; }
HOST=${SHARE#//}; HOST=${HOST%%/*}
IP=$(getent ahostsv4 "$HOST" | awk 'NR==1{print $1}')
[[ -n "$IP" ]] || { echo "can't resolve $HOST"; exit 1; }
DEVICE="//$IP/${SHARE#//$HOST/}"

# user and password from a credentials file (username=..., password=...,
# optionally domain=...), so they never need to be typed or shown; else asked
CRED=${SMB_CREDENTIALS:-$HOME/.config/photoview-smb.cred}
SMB_USER=""; SMB_PASS=""; SMB_DOMAIN=""
if [[ -r "$CRED" ]]; then
  while IFS='=' read -r k v; do
    v=${v%$'\r'}
    case "${k// /}" in
      username|user) SMB_USER=$v ;;
      password|pass) SMB_PASS=$v ;;
      domain) SMB_DOMAIN=$v ;;
    esac
  done < "$CRED"
  echo "Credentials from $CRED (user $SMB_USER)"
else
  read -rp "SMB user for $HOST: " SMB_USER
  read -rsp "Password: " SMB_PASS; echo
fi
[[ -n "$SMB_DOMAIN" ]] && SMB_USER="$SMB_DOMAIN\\$SMB_USER"
[[ "$SMB_PASS" == *,* ]] && { echo "a comma in the password can't be passed to the SMB mount"; exit 1; }
OPTS="addr=$IP,username=$SMB_USER,password=$SMB_PASS,ro,vers=3.0,uid=999,gid=999,file_mode=0444,dir_mode=0555"
[[ "$SMB_USER" == *\\* ]] && OPTS="addr=$IP,domain=${SMB_USER%%\\*},username=${SMB_USER#*\\},password=$SMB_PASS,ro,vers=3.0,uid=999,gid=999,file_mode=0444,dir_mode=0555"

docker rm -f pvfaces >/dev/null 2>&1 || true
docker rm -f pvlocal-app >/dev/null 2>&1 || true
docker volume rm pv-smb >/dev/null 2>&1 || true
docker volume create --driver local --opt type=cifs --opt "device=$DEVICE" --opt "o=$OPTS" pv-smb >/dev/null
unset SMB_PASS OPTS

# the share is mounted when the first container uses it
if ! docker run --rm -v pv-smb:/smb:ro alpine sh -c 'ls /smb >/dev/null'; then
  docker volume rm pv-smb >/dev/null
  start_photoview
  echo "Mounting $DEVICE failed (user, password, path or SMB version?)."
  exit 1
fi
echo "Share mounted: $(docker run --rm -v pv-smb:/smb:ro alpine sh -c 'find /smb -type f | wc -l') files"

start_photoview -v pv-smb:/smb:ro

TOKEN=$(gql - 'mutation{authorizeUser(username:"admin",password:"admin"){token}}' | python3 -c 'import json,sys; print(json.load(sys.stdin)["data"]["authorizeUser"]["token"])')
gql "$TOKEN" 'mutation{userAddRootPath(id:"1",rootPath:"/smb"){id}}' >/dev/null || true
gql "$TOKEN" 'mutation{scanUser(userId:"1"){success message}}'; echo

docker run -d --name pvfaces --network pvlocal -v pv-smb:/smb:ro \
  -e PHOTOVIEW_API_URL=http://pvlocal-app/api -e PHOTOVIEW_FACE_API_KEY=$KEY \
  -e POLL_SECONDS=15 \
  photoview-faces:latest >/dev/null

cat <<EOF
Photoview scans /smb now; the face service picks up each scanned photo.
  Photoview:  http://localhost:8000  (admin/admin) -> Personen
  Progress:   docker logs -f pvfaces
  Settings:   http://localhost:8000/settings -> Externe Gesichtserkennung
  Stop:       face-service/local-smb-test.sh stop
EOF
