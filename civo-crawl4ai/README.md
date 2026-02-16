# Crawl4AI Kubernetes Deployment on Civo

## Configuration Summary

| Item | Value |
|------|-------|
| **Node type** | Performance Large (`g4p.kube.large`) — 64GB / 16 cores |
| **Node count** | 3 initial, autoscales to 7 |
| **Pod requests** | `cpu: 2`, `memory: 8Gi` |
| **Pod limits** | `cpu: 3`, `memory: 9Gi` |
| **Pods per node** | ~6 (safe target) |
| **Total pod capacity** | 18 → 42 pods |

---

## Prerequisites

1. **Civo CLI installed** and authenticated
2. **kubectl installed**
3. **Cluster created** with autoscaler (Steps 1-4 from the guide)

---

## Quick Deploy (Windows PowerShell)

### Option 1: Using Kustomize (Recommended)

```powershell
# Apply all resources at once
kubectl apply -k .
```

### Option 2: Apply files individually

```powershell
# Create namespace first
kubectl apply -f namespace.yaml

# Apply deployment, service, and HPA
kubectl apply -f deployment.yaml
kubectl apply -f service.yaml
kubectl apply -f hpa.yaml
```

---

## Configure Cluster Autoscaler (min 3, max 7 nodes)

After cluster creation, edit the autoscaler:

```powershell
kubectl edit deployment cluster-autoscaler -n kube-system
```

Find and change:
```yaml
- --nodes=1:10:workers
```

To:
```yaml
- --nodes=3:7:workers
```

---

## Verify Deployment

```powershell
# Check nodes
kubectl get nodes

# Check pods distribution
kubectl get pods -n crawl4ai -o wide

# Check HPA status
kubectl get hpa -n crawl4ai

# Check service (get external IP)
kubectl get svc -n crawl4ai

# Check autoscaler logs
kubectl logs -n kube-system deployment/cluster-autoscaler --tail=50
```

---

## Test Crawl4AI

```powershell
# Port forward for local testing
kubectl port-forward svc/crawl4ai 11235:80 -n crawl4ai

# In another terminal, test health endpoint
curl http://localhost:11235/health

# Or use the external LoadBalancer IP
# (Get it from: kubectl get svc -n crawl4ai)
```

---

## Using Secrets (Optional)

If you need API keys:

1. Copy `secrets.yaml.example` to `secrets.yaml`
2. Fill in your actual API keys
3. Apply: `kubectl apply -f secrets.yaml`
4. Uncomment the env section in `deployment.yaml`
5. Uncomment `secrets.yaml` in `kustomization.yaml`
6. Re-apply: `kubectl apply -k .`

**Important:** Add `secrets.yaml` to `.gitignore`!

---

## Scaling Commands

```powershell
# Manual scale (bypasses HPA temporarily)
kubectl scale deployment crawl4ai --replicas=20 -n crawl4ai

# Watch HPA activity
kubectl get hpa -n crawl4ai -w

# Watch pods
kubectl get pods -n crawl4ai -w

# Check resource usage
kubectl top nodes
kubectl top pods -n crawl4ai
```

---

## Troubleshooting

```powershell
# Check pod logs
kubectl logs -n crawl4ai -l app=crawl4ai --tail=100

# Describe a specific pod
kubectl describe pod <pod-name> -n crawl4ai

# Check events
kubectl get events -n crawl4ai --sort-by='.lastTimestamp'

# Check autoscaler decisions
kubectl logs -n kube-system deployment/cluster-autoscaler -f
```

---

## Files

| File | Description |
|------|-------------|
| `namespace.yaml` | Creates the `crawl4ai` namespace |
| `deployment.yaml` | Crawl4AI deployment with resource limits and probes |
| `service.yaml` | LoadBalancer service exposing port 80 |
| `hpa.yaml` | Horizontal Pod Autoscaler (12-42 replicas) |
| `secrets.yaml.example` | Template for API key secrets |
| `kustomization.yaml` | Kustomize config for applying all resources |
