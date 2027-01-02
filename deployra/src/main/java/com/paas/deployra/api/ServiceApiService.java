package com.paas.deployra.api;

import com.paas.deployra.api.dto.DeploymentDtos;
import com.paas.deployra.api.dto.ServiceDtos;
import com.paas.deployra.common.InvalidRequestException;
import com.paas.deployra.entitlement.EntitlementService;
import com.paas.deployra.paas.AppService;
import com.paas.deployra.paas.AppServiceRepository;
import com.paas.deployra.paas.Deployment;
import com.paas.deployra.paas.DeploymentRepository;
import com.paas.deployra.paas.Project;
import com.paas.deployra.paas.SourceUpload;
import com.paas.deployra.paas.SourceUploadService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Objects;

@Service
public class ServiceApiService {

    private final AppServiceRepository services;
    private final DeploymentRepository deployments;
    private final EntitlementService entitlements;
    private final ProjectApiService projects;
    private final SourceUploadService sourceUploads;

    @Autowired
    public ServiceApiService(AppServiceRepository services,
            DeploymentRepository deployments,
            EntitlementService entitlements,
            ProjectApiService projects,
            SourceUploadService sourceUploads) {
        this.services = services;
        this.deployments = deployments;
        this.entitlements = entitlements;
        this.projects = projects;
        this.sourceUploads = sourceUploads;
    }

    public ServiceApiService(AppServiceRepository services,
            DeploymentRepository deployments,
            EntitlementService entitlements,
            ProjectApiService projects) {
        this(services, deployments, entitlements, projects, null);
    }

    @Transactional
    public ServiceDtos.Summary create(Long projectId, Long userId, ServiceDtos.CreateRequest request) {
        Project project = projects.requireOwned(projectId, userId);
        AppService.Type type = request.type() == null
                ? AppService.Type.APP
                : request.type();
        int memoryMb = request.memoryMb() == null ? 256 : request.memoryMb();

        entitlements.requireCanCreateService(userId, type, memoryMb);

        AppService service = new AppService();
        service.setProject(project);
        service.setName(request.name().trim());
        service.setType(type);
        service.setRepoUrl(blankToNull(request.repoUrl()));
        if (request.branch() != null && !request.branch().isBlank()) {
            service.setBranch(request.branch().trim());
        }
        if (request.rootDir() != null && !request.rootDir().isBlank()) {
            service.setRootDir(request.rootDir().trim());
        }
        if (request.dockerfilePath() != null && !request.dockerfilePath().isBlank()) {
            service.setDockerfilePath(request.dockerfilePath().trim());
        }
        if (request.port() != null) {
            service.setPort(request.port());
        }
        if (request.healthcheckPath() != null && !request.healthcheckPath().isBlank()) {
            service.setHealthcheckPath(request.healthcheckPath().trim());
        }
        service.setMemoryMb(memoryMb);
        services.save(service);
        return toSummary(service);
    }

    @Transactional(readOnly = true)
    public ServiceDtos.Detail get(Long id, Long userId) {
        AppService service = requireOwned(id, userId);
        return new ServiceDtos.Detail(
                service.getId(),
                service.getProject().getId(),
                service.getProject().getName(),
                service.getName(),
                service.getSlug(),
                service.getType(),
                service.getStatus(),
                service.getRepoUrl(),
                service.getBranch(),
                service.getRootDir(),
                service.getDockerfilePath(),
                service.getPort(),
                service.getHealthcheckPath(),
                service.getMemoryMb(),
                service.getCpuMillicores(),
                service.getSuspendedReason(),
                service.getLastActiveAt(),
                service.getCreatedAt());
    }

    @Transactional(readOnly = true)
    public List<DeploymentDtos.View> listDeployments(Long serviceId, Long userId) {
        requireOwned(serviceId, userId);
        return deployments.findByServiceIdOrderByCreatedAtDesc(serviceId).stream()
                .map(this::toView)
                .toList();
    }

    @Transactional(readOnly = true)
    public DeploymentDtos.View latestDeployment(Long serviceId, Long userId) {
        requireOwned(serviceId, userId);
        List<Deployment> list = deployments.findByServiceIdOrderByCreatedAtDesc(serviceId);
        if (list.isEmpty()) {
            throw new ApiNotFoundException("Chưa có lần deploy nào");
        }
        return toView(list.getFirst());
    }

    /**
     * Đẩy một yêu cầu deploy thật vào hàng đợi của {@link SourceUploadService}:
     * ưu tiên repo GitHub nếu đã cấu hình, ngược lại dùng file zip của lần deploy
     * gần nhất. Không bọc {@code @Transactional} để bản ghi commit xong trước khi
     * worker nhận từ hàng đợi.
     */
    public DeploymentDtos.View enqueueDeploy(Long serviceId, Long userId) {
        AppService service = requireOwned(serviceId, userId);
        entitlements.requireCanBuild(userId);
        entitlements.requireCanStartService(userId, service);

        if (sourceUploads == null) {
            throw new IllegalStateException("SourceUploadService chưa được cấu hình");
        }

        if (service.getRepoUrl() != null && !service.getRepoUrl().isBlank()) {
            return toView(sourceUploads.deployFromGit(userId, serviceId));
        }

        Long latestUploadId = deployments.findByServiceIdOrderByCreatedAtDesc(serviceId).stream()
                .map(Deployment::getUpload)
                .filter(Objects::nonNull)
                .map(SourceUpload::getId)
                .findFirst()
                .orElseThrow(() -> new InvalidRequestException(
                        "Service chưa gắn repo GitHub hoặc chưa upload file .zip để deploy"));

        return toView(sourceUploads.deployUpload(userId, serviceId, latestUploadId));
    }

    private AppService requireOwned(Long serviceId, Long userId) {
        if (userId == null) {
            throw new ApiUnauthorizedException("Chưa đăng nhập");
        }

        return services.findByIdAndProjectOwnerIdAndDeletedAtIsNull(serviceId, userId)
                .filter(service -> service.getProject().getDeletedAt() == null)
                .orElseThrow(() -> new ApiNotFoundException("Không tìm thấy service"));
    }

    private ServiceDtos.Summary toSummary(AppService service) {
        return new ServiceDtos.Summary(
                service.getId(),
                service.getProject().getId(),
                service.getName(),
                service.getSlug(),
                service.getType(),
                service.getStatus(),
                service.getRepoUrl(),
                service.getBranch(),
                service.getPort(),
                service.getMemoryMb(),
                service.getCreatedAt());
    }

    private DeploymentDtos.View toView(Deployment deployment) {
        return new DeploymentDtos.View(
                deployment.getId(),
                deployment.getStatus(),
                deployment.getTrigger(),
                deployment.getSourceType(),
                deployment.getCommitSha(),
                deployment.getImage(),
                deployment.getBuildSeconds(),
                deployment.getBuildLog(),
                deployment.getCreatedAt(),
                deployment.getFinishedAt());
    }

    private static String blankToNull(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.trim();
    }
}
