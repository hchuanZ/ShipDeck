export const DEPLOY_SCRIPT = String.raw`
set -eu
target="shipdeck-$1"
release="$2"
candidate="shipdeck-release-$release"
network="$target-net"
gateway="$target-proxy"
image="$3"
bind="$4"
host_port="$5"
app_port="$6"
health_path="$7"
exact_image="$8"
proxy_image="$9"
shift 9
image_source="$1"

umask 077
mkdir -p "$HOME/.shipdeck/locks"
exec 9>"$HOME/.shipdeck/locks/$target"
if ! flock -w 45 9; then
  echo '上一次 SSH 调用仍持有目标锁，等待重新核对。'
  exit 75
fi

active_release() {
  docker exec "$gateway" wget -qO- -T 2 http://127.0.0.1:8090/ 2>/dev/null || true
}

result() {
  printf 'SHIPDECK_RESULT %s\n' "$(docker inspect -f '{{.Image}}' "$candidate")"
}

owns_container() {
  test "$(docker inspect -f '{{index .Config.Labels "shipdeck.target"}}' "$1")" = "$target"
}

if docker network inspect "$network" >/dev/null 2>&1; then
  test "$(docker network inspect -f '{{index .Labels "shipdeck.target"}}' "$network")" = "$target"
else
  docker network create --label "shipdeck.target=$target" "$network" >/dev/null
fi

if docker container inspect "$gateway" >/dev/null 2>&1; then
  owns_container "$gateway"
  test "$(docker port "$gateway" 80/tcp)" = "$bind:$host_port"
  if [ "$(docker inspect -f '{{.State.Running}}' "$gateway")" != true ]; then docker start "$gateway" >/dev/null; fi
else
  echo '创建独立入口。'
  docker run -d --name "$gateway" --network "$network" --restart unless-stopped \
    --label "shipdeck.target=$target" --publish "$bind:$host_port:80" "$proxy_image" sh -ec \
    'test -e /etc/nginx/conf.d/shipdeck.conf || printf "server { listen 80; return 503; }\n" > /etc/nginx/conf.d/shipdeck.conf; rm -f /etc/nginx/conf.d/default.conf; exec nginx -g "daemon off;"' >/dev/null
fi

previous="$(active_release)"
if [ "$previous" = "$release" ]; then
  echo '已确认该版本是当前入口。'
  result
  exit 0
fi

if [ -n "$exact_image" ]; then
  echo '使用历史发布的本地镜像 ID。'
  docker image inspect "$exact_image" >/dev/null
  image_id="$exact_image"
elif [ "$image_source" = local ]; then
  echo '读取目标主机上已有的镜像。'
  image_id="$(docker image inspect -f '{{.Id}}' "$image")"
else
  echo '拉取镜像。'
  docker pull "$image"
  image_id="$(docker image inspect -f '{{.Id}}' "$image")"
fi

if docker container inspect "$candidate" >/dev/null 2>&1; then
  owns_container "$candidate"
  docker rm -f "$candidate" >/dev/null
fi

echo '启动候选容器。'
docker run -d --name "$candidate" --network "$network" --restart unless-stopped \
  --label "shipdeck.target=$target" --label "shipdeck.release=$release" "$image_id" >/dev/null

echo '验证候选容器的 HTTP 健康检查。'
healthy=0
for attempt in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do
  state="$(docker inspect -f '{{.State.Status}}' "$candidate")"
  if [ "$state" = exited ] || [ "$state" = restarting ]; then
    echo "候选容器状态：$state"
    break
  fi
  if docker exec "$gateway" wget -q -T 2 -O /dev/null "http://$candidate:$app_port$health_path"; then
    healthy=1
    break
  fi
  sleep 1
done
if [ "$healthy" != 1 ]; then
  echo '候选容器健康检查失败，入口保持现有配置。'
  docker logs --tail 30 "$candidate" 2>&1 | head -c 12000 || true
  docker rm -f "$candidate" >/dev/null || true
  exit 20
fi

echo '健康检查通过，切换稳定入口。'
docker exec -i "$gateway" sh -ec '
  cd /etc/nginx/conf.d
  cp shipdeck.conf shipdeck.previous
  cat > shipdeck.next
  mv shipdeck.next shipdeck.conf
  if nginx -t && nginx -s reload; then exit 0; fi
  mv shipdeck.previous shipdeck.conf
  nginx -s reload
  exit 21
' <<CONFIG
server {
  listen 127.0.0.1:8090;
  location / { return 200 "$release"; }
}
server {
  listen 80;
  location / {
    proxy_pass http://$candidate:$app_port;
    proxy_http_version 1.1;
    proxy_set_header Host \$host;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
  }
}
CONFIG

routed=0
for attempt in 1 2 3 4 5; do
  if [ "$(active_release)" = "$release" ]; then routed=1; break; fi
  sleep 1
done
if [ "$routed" != 1 ]; then
  docker exec "$gateway" sh -ec 'cd /etc/nginx/conf.d; mv shipdeck.previous shipdeck.conf; nginx -t; nginx -s reload'
  echo '入口切换未得到确认，已恢复上一份入口配置。'
  exit 22
fi

docker ps -aq --filter "label=shipdeck.target=$target" --filter 'label=shipdeck.release' |
while read -r container; do
  version="$(docker inspect -f '{{index .Config.Labels "shipdeck.release"}}' "$container" 2>/dev/null)" || continue
  if [ "$version" != "$release" ] && [ "$version" != "$previous" ]; then
    docker rm -f "$container" >/dev/null 2>&1 || true
  fi
done
echo '入口已指向候选版本。'
result
`;
