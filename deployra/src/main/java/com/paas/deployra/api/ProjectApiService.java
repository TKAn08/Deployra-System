package com.paas.deployra.api;

import com.paas.deployra.account.User;
import com.paas.deployra.account.UserRepository;
import com.paas.deployra.api.dto.ProjectDtos;
import com.paas.deployra.api.dto.ServiceDtos;
import com.paas.deployra.entitlement.EntitlementService;
import com.paas.deployra.paas.AppService;
import com.paas.deployra.paas.AppServiceRepository;
import com.paas.deployra.paas.Project;
import com.paas.deployra.paas.ProjectRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;

@Service
public class ProjectApiService {

    private final ProjectRepository projects;
    private final AppServiceRepository services;
    private final EntitlementService entitlements;
    private final UserRepository userRepository;

    public ProjectApiService(
            ProjectRepository projects,
            AppServiceRepository services,
            EntitlementService entitlements,
            UserRepository userRepository) {
        this.projects = projects;
        this.services = services;
        this.entitlements = entitlements;
        this.userRepository = userRepository;
    }

    @Transactional(readOnly = true)
    public List<ProjectDtos.Summary> list(Long userId) {
        if (userId == null) {
            throw new ApiUnauthorizedException("Chưa đăng nhập");
        }
        return projects.findByOwnerIdAndDeletedAtIsNullOrderByCreatedAtDesc(userId)
                .stream()
                .map(project -> new ProjectDtos.Summary(
                project.getId(),
                project.getName(),
                project.getCreatedAt(),
                services.findByProjectIdAndDeletedAtIsNull(project.getId()).size()))
                .toList();
    }

    @Transactional(readOnly = true)
    public ProjectDtos.Detail get(Long id, Long userId) {
        Project project = requireOwned(id, userId);
        List<ServiceDtos.Summary> serviceViews = services.findByProjectIdAndDeletedAtIsNull(project.getId())
                .stream()
                .map(this::toSummary)
                .toList();
        return new ProjectDtos.Detail(project.getId(), project.getName(), project.getCreatedAt(), serviceViews);
    }

    @Transactional
    public ProjectDtos.Summary create(Long userId, ProjectDtos.CreateRequest request) {
        if (userId == null) {
            throw new ApiUnauthorizedException("Chưa đăng nhập");
        }

        User owner = userRepository.findById(userId)
                .filter(user -> Boolean.TRUE.equals(user.getIsActive()))
                .orElseThrow(() -> new ApiUnauthorizedException(
                "Tài khoản không tồn tại hoặc đã bị khóa"));

        entitlements.requireCanCreateProject(userId);

        Project project = new Project();
        project.setOwner(owner);
        project.setName(request.name().trim());
        projects.save(project);

        return new ProjectDtos.Summary(
                project.getId(), project.getName(), project.getCreatedAt(), 0);
    }

    @Transactional
    public void delete(Long id, Long userId) {
        Project project = requireOwned(id, userId);
        project.setDeletedAt(Instant.now());
        for (AppService service : services.findByProjectIdAndDeletedAtIsNull(project.getId())) {
            service.setDeletedAt(Instant.now());
        }
    }

    Project requireOwned(Long projectId, Long userId) {
        if (userId == null) {
            throw new ApiUnauthorizedException("Chưa đăng nhập");
        }

        return projects.findByIdAndOwnerIdAndDeletedAtIsNull(projectId, userId)
                .orElseThrow(() -> new ApiNotFoundException("Không tìm thấy project"));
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
}
