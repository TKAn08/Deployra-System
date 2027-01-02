package com.paas.deployra.api;

import com.paas.deployra.account.User;
import com.paas.deployra.account.UserRepository;
import com.paas.deployra.common.ApiExceptionHandler;
import com.paas.deployra.common.QuotaExceededException;
import com.paas.deployra.entitlement.EntitlementCodes;
import com.paas.deployra.entitlement.EntitlementService;
import com.paas.deployra.paas.AppService;
import com.paas.deployra.paas.AppServiceRepository;
import com.paas.deployra.paas.Project;
import com.paas.deployra.paas.ProjectRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.junit.jupiter.api.AfterEach;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class ProjectControllerTest {

    private ProjectRepository projects;
    private AppServiceRepository services;
    private UserRepository users;
    private EntitlementService entitlements;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(3L, null, List.of()));
        projects = mock(ProjectRepository.class);
        services = mock(AppServiceRepository.class);
        users = mock(UserRepository.class);
        entitlements = mock(EntitlementService.class);
        mvc = MockMvcBuilders
                .standaloneSetup(new ProjectController(projects, services, users, entitlements))
                .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver())
                .setControllerAdvice(new ApiExceptionHandler(), new RestExceptionAdvice())
                .build();
    }

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void createProjectReturns201WhenWithinQuota() throws Exception {
        User user = new User();
        user.setId(3L);
        user.setIsActive(true);
        when(users.findById(3L)).thenReturn(Optional.of(user));
        when(projects.save(any(Project.class))).thenAnswer(inv -> {
            Project p = inv.getArgument(0);
            p.setId(10L);
            p.setCreatedAt(Instant.now());
            return p;
        });

        mvc.perform(post("/api/projects")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Shop App\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(10))
                .andExpect(jsonPath("$.name").value("Shop App"))
                .andExpect(jsonPath("$.ownerId").value(3));

        verify(entitlements).requireCanCreateProject(3L);
    }

    @Test
    void createProjectOverQuotaReturns403() throws Exception {
        User user = new User();
        user.setId(3L);
        user.setIsActive(true);
        when(users.findById(3L)).thenReturn(Optional.of(user));
        doThrow(new QuotaExceededException(EntitlementCodes.MAX_PROJECTS, "Đã đạt số project tối đa"))
                .when(entitlements).requireCanCreateProject(3L);

        mvc.perform(post("/api/projects")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Second App\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("quota_exceeded"));
    }

    @Test
    void createProjectWithBlankNameReturns400() throws Exception {
        mvc.perform(post("/api/projects")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"   \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("invalid_request"));
    }

    @Test
    void deleteProjectSoftDeletesProjectAndServices() throws Exception {
        Project project = new Project();
        project.setId(10L);
        AppService service = new AppService();
        when(projects.findByIdAndOwnerIdAndDeletedAtIsNull(10L, 3L))
                .thenReturn(Optional.of(project));
        when(services.findByProjectIdAndDeletedAtIsNull(10L)).thenReturn(List.of(service));

        mvc.perform(delete("/api/projects/10"))
                .andExpect(status().isNoContent());

        verify(projects).save(argThat(p -> p.getDeletedAt() != null));
        verify(services).save(argThat(s -> s.getDeletedAt() != null));
    }
}
